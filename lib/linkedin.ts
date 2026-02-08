import axios, { AxiosError } from "axios";

const LINKEDIN_BASE = "https://www.linkedin.com";
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36";

// The queryId from LinkedIn's frontend — may need updating if LinkedIn deploys a new version
const SAVED_POSTS_QUERY_ID =
  "voyagerSearchDashClusters.ef3d0937fb65bd7812e32e5a85028e79";

interface LinkedInProfile {
  name: string;
  email?: string;
}

export interface LinkedInSavedPost {
  postUrn: string;
  text: string | null;
  authorName: string | null;
  authorHeadline: string | null;
  authorProfileImage: string | null;
  postUrl: string | null;
  postedAt: Date | null;
  savedAt: Date | null;
}

/**
 * Get a real JSESSIONID by hitting LinkedIn with the li_at cookie.
 */
async function getSessionId(liAtCookie: string): Promise<string> {
  const res = await axios.get(LINKEDIN_BASE, {
    headers: {
      Cookie: `li_at=${liAtCookie}`,
      "User-Agent": USER_AGENT,
    },
    maxRedirects: 5,
    timeout: 15000,
    validateStatus: () => true,
  });

  const setCookies = res.headers["set-cookie"] || [];
  for (const cookie of setCookies) {
    const match = cookie.match(/JSESSIONID="?([^";]+)"?/);
    if (match) {
      return match[1];
    }
  }

  return `ajax:${Date.now()}`;
}

function buildHeaders(liAtCookie: string, jsessionId: string) {
  const csrfToken = jsessionId.replace(/"/g, "");
  return {
    Cookie: `li_at=${liAtCookie}; JSESSIONID="${csrfToken}"`,
    "User-Agent": USER_AGENT,
    "X-Restli-Protocol-Version": "2.0.0",
    "Csrf-Token": csrfToken,
    Accept: "application/vnd.linkedin.normalized+json+2.1",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: "https://www.linkedin.com/my-items/saved-posts/",
    "X-Li-Lang": "en_US",
    "X-Li-Page-Instance":
      "urn:li:page:d_flagship3_myitems_savedposts;",
    "X-Li-Track": JSON.stringify({
      clientVersion: "1.13.42322",
      mpVersion: "1.13.42322",
      osName: "web",
      timezoneOffset: 5.5,
      timezone: "Asia/Calcutta",
      deviceFormFactor: "DESKTOP",
      mpName: "voyager-web",
      displayDensity: 2,
      displayWidth: 2560,
      displayHeight: 1600,
    }),
    "Sec-Fetch-Dest": "empty",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Site": "same-origin",
  };
}

/**
 * Validate a li_at cookie by fetching the user's own profile.
 */
export async function validateCookie(
  liAtCookie: string
): Promise<LinkedInProfile> {
  const jsessionId = await getSessionId(liAtCookie);
  const headers = buildHeaders(liAtCookie, jsessionId);

  const res = await axios.get(`${LINKEDIN_BASE}/voyager/api/me`, {
    headers,
    maxRedirects: 0,
    timeout: 15000,
    validateStatus: (status) => status < 400,
  });

  const data = res.data;
  const firstName = data?.miniProfile?.firstName || data?.firstName || "";
  const lastName = data?.miniProfile?.lastName || data?.lastName || "";
  const name = `${firstName} ${lastName}`.trim() || "LinkedIn User";

  return { name, email: data?.miniProfile?.emailAddress };
}

export interface FetchSavedPostsResult {
  posts: LinkedInSavedPost[];
  paginationToken: string | null;
  hasMore: boolean;
}

/**
 * Fetch saved posts from LinkedIn using the search GraphQL endpoint.
 * Accepts an optional startToken to resume pagination from a previous sync.
 */
export async function fetchSavedPosts(
  liAtCookie: string,
  options: { maxPages?: number; startToken?: string | null; startOffset?: number } = {}
): Promise<FetchSavedPostsResult> {
  const { maxPages = 10, startToken = null, startOffset = 0 } = options;
  const jsessionId = await getSessionId(liAtCookie);
  const headers = buildHeaders(liAtCookie, jsessionId);
  const allPosts: LinkedInSavedPost[] = [];
  const PAGE_COUNT = 10;
  let paginationToken: string | null = startToken;
  let hasMore = false;

  for (let page = 0; page < maxPages; page++) {
    const start = startOffset + page * PAGE_COUNT;

    let variables: string;
    if (paginationToken) {
      variables = `(start:${start},paginationToken:${paginationToken},query:(flagshipSearchIntent:SEARCH_MY_ITEMS_SAVED_POSTS))`;
    } else {
      variables = `(start:${start},count:${PAGE_COUNT},query:(flagshipSearchIntent:SEARCH_MY_ITEMS_SAVED_POSTS,queryParameters:List((key:savedPostType,value:List(ALL)))))`;
    }

    const url = `${LINKEDIN_BASE}/voyager/api/graphql?includeWebMetadata=true&variables=${variables}&queryId=${SAVED_POSTS_QUERY_ID}`;

    let res;
    try {
      res = await axios.get(url, {
        headers,
        maxRedirects: 0,
        timeout: 30000,
        validateStatus: (status) => status < 400,
      });
    } catch (err) {
      if (err instanceof AxiosError) {
        console.error(
          `LinkedIn fetch page ${page} failed:`,
          err.response?.status,
          err.response?.data?.message || err.message
        );
      }
      if (page === 0) throw err;
      break;
    }

    const data = res.data;

    // Build lookup of all included entities by entityUrn
    const included: Record<string, Record<string, unknown>> = {};
    if (Array.isArray(data?.included)) {
      for (const item of data.included) {
        if (item.entityUrn) {
          included[item.entityUrn] = item;
        }
      }
    }

    // Extract ordered entity URNs from the query result structure,
    // then resolve them from the included lookup
    const orderedUrns = extractOrderedUrns(data);

    // Parse search result entities into saved posts
    const posts = parseSearchResults(included, orderedUrns);

    if (posts.length === 0) {
      break;
    }

    // Dedup
    const existingUrns = new Set(allPosts.map((p) => p.postUrn));
    const newPosts = posts.filter((p) => !existingUrns.has(p.postUrn));
    allPosts.push(...newPosts);

    if (newPosts.length === 0) {
      break;
    }

    // Extract pagination token from response for next page
    try {
      const outer = data?.data as Record<string, unknown> | undefined;
      const inner = outer?.data as Record<string, unknown> | undefined;
      const search = inner?.searchDashClustersByAll as Record<string, unknown> | undefined;
      const metadata = search?.metadata as Record<string, unknown> | undefined;
      if (metadata?.paginationToken && typeof metadata.paginationToken === "string") {
        paginationToken = metadata.paginationToken;
        hasMore = true;
      }
    } catch { /* ignore */ }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return { posts: allPosts, paginationToken, hasMore };
}

/**
 * Extract plain text from LinkedIn's TextViewModel objects.
 * These have the shape: { text: "actual string", textDirection: "...", ... }
 * Or it could just be a plain string.
 */
function extractText(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) {
    const obj = value as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text;
  }
  return null;
}

/**
 * Extract image URL from LinkedIn's image model.
 */
function extractImageUrl(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null) {
    const obj = value as Record<string, unknown>;
    // vectorImage format
    const rootUrl = obj.rootUrl as string | undefined;
    const artifacts = obj.artifacts as Array<Record<string, unknown>> | undefined;
    if (rootUrl && artifacts && artifacts.length > 0) {
      const artifact = artifacts[artifacts.length - 1];
      return rootUrl + ((artifact?.fileIdentifyingUrlPathSegment as string) || "");
    }
    // Direct URL
    if (typeof obj.url === "string") return obj.url;
  }
  return null;
}

/**
 * Extract the actual activity URN from the wrapper entityResultViewModel URN.
 * Input:  "urn:li:fsd_entityResultViewModel:(urn:li:activity:123,SEARCH_SRP,DEFAULT)"
 * Output: "urn:li:activity:123"
 */
function extractActivityUrn(urn: string): string {
  const match = urn.match(/urn:li:(?:activity|ugcPost):\d+/);
  return match ? match[0] : urn;
}

/**
 * Extract the post creation timestamp from a LinkedIn activity URN.
 * LinkedIn uses Snowflake-like IDs where: timestamp_ms = id >> 22
 */
function extractTimestampFromUrn(activityUrn: string): Date | null {
  const idMatch = activityUrn.match(/(\d+)$/);
  if (!idMatch) return null;
  try {
    const id = BigInt(idMatch[1]);
    const timestampMs = Number(id >> BigInt(22));
    const date = new Date(timestampMs);
    // Sanity check: should be between 2010 and 2030
    if (date.getFullYear() >= 2010 && date.getFullYear() <= 2030) {
      return date;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Extract ordered entity URNs from the LinkedIn GraphQL response structure.
 * The response has a `data` field with the query result containing ordered references
 * to entities in the `included` array. This function traverses the data structure
 * to find the ordered list of fsd_entityResultViewModel URNs.
 */
function extractOrderedUrns(responseData: Record<string, unknown>): string[] {
  try {
    // Response structure: responseData.data.data.searchDashClustersByAll.elements[0].items[]
    // responseData.data is { data: { searchDashClustersByAll: ... }, extensions: ... }
    const outerData = responseData.data as Record<string, unknown> | undefined;
    if (!outerData) return [];

    const innerData = outerData.data as Record<string, unknown> | undefined;
    if (!innerData) return [];

    const searchResults = innerData.searchDashClustersByAll as Record<string, unknown> | undefined;
    if (!searchResults) return [];

    const elements = searchResults.elements as unknown[];
    if (!Array.isArray(elements)) return [];

    return extractOrderedUrnsFromElements(elements);
  } catch {
    return [];
  }
}

function extractOrderedUrnsFromElements(elements: unknown[]): string[] {
  const urns: string[] = [];

  for (const element of elements) {
    if (!element || typeof element !== "object") continue;
    const cluster = element as Record<string, unknown>;

    // Each cluster has items
    const items = (cluster.items || cluster["*items"]) as unknown[];
    if (!Array.isArray(items)) {
      // The element itself might be a string URN reference
      if (typeof element === "string" && (element as string).includes("fsd_entityResultViewModel")) {
        urns.push(element as string);
      }
      continue;
    }

    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const itemObj = item as Record<string, unknown>;

      // item.item.entityResult or item["*item"]
      const innerItem = (itemObj.item || itemObj["*item"]) as Record<string, unknown> | string;
      if (!innerItem) continue;

      if (typeof innerItem === "string") {
        if (innerItem.includes("fsd_entityResultViewModel")) {
          urns.push(innerItem);
        }
        continue;
      }

      // innerItem.entityResult could be the URN reference
      const entityResult =
        (innerItem.entityResult as string) ||
        (innerItem["*entityResult"] as string) ||
        (innerItem.entityUrn as string);

      if (entityResult && typeof entityResult === "string") {
        if (entityResult.includes("fsd_entityResultViewModel")) {
          urns.push(entityResult);
        }
      }
    }
  }

  return urns;
}

/**
 * Parse saved posts from LinkedIn's search result included entities.
 * If orderedUrns is provided, processes entities in that order (preserving LinkedIn's sort).
 * Otherwise falls back to iterating all included entities.
 */
function parseSearchResults(
  included: Record<string, Record<string, unknown>>,
  orderedUrns: string[] = []
): LinkedInSavedPost[] {
  const posts: LinkedInSavedPost[] = [];

  // If we have ordered URNs, use them to process entities in the correct order.
  // Otherwise fall back to iterating all included entities.
  let entriesToProcess: [string, Record<string, unknown>][];

  if (orderedUrns.length > 0) {
    entriesToProcess = orderedUrns
      .filter((urn) => included[urn])
      .map((urn) => [urn, included[urn]]);
  } else {
    entriesToProcess = Object.entries(included).filter(
      ([urn]) =>
        urn.includes("fsd_entityResultViewModel") &&
        (urn.includes("activity:") || urn.includes("ugcPost:"))
    );
  }

  for (const [urn, entity] of entriesToProcess) {
    // Only process search result entities that contain activity URNs
    if (!urn.includes("fsd_entityResultViewModel")) continue;
    if (!urn.includes("activity:") && !urn.includes("ugcPost:")) continue;

    const activityUrn = extractActivityUrn(urn);

    // title = author name (TextViewModel)
    const authorName = extractText(entity.title);

    // primarySubtitle = author headline (TextViewModel)
    const authorHeadline = extractText(entity.primarySubtitle);

    // summary = post preview text (TextViewModel)
    // Also check insightText, secondarySubtitle for post content
    let text =
      extractText(entity.summary) ||
      extractText(entity.insightText) ||
      extractText(entity.secondarySubtitle) ||
      null;

    // If no text found in direct fields, look for the post content
    // in referenced entities
    if (!text) {
      const contentRef =
        (entity["*content"] as string) ||
        (entity["*update"] as string) ||
        "";
      if (contentRef && included[contentRef]) {
        const content = included[contentRef];
        text =
          extractText(content.commentary) ||
          extractText(content.text) ||
          extractText(content.summary) ||
          null;
      }
    }

    // Profile image from the entity's image field
    let authorProfileImage: string | null = null;
    const image = entity.image as Record<string, unknown> | undefined;
    if (image) {
      // Could be nested under attributes[0].detailData.nonEntityProfilePicture.vectorImage
      const attributes = image.attributes as Array<Record<string, unknown>> | undefined;
      if (attributes && attributes.length > 0) {
        const detailData = attributes[0].detailData as Record<string, unknown> | undefined;
        if (detailData) {
          const profilePic = (detailData.nonEntityProfilePicture || detailData.profilePicture) as Record<string, unknown> | undefined;
          if (profilePic) {
            authorProfileImage = extractImageUrl(profilePic.vectorImage);
          }
        }
      }
      // Direct image URL
      if (!authorProfileImage) {
        authorProfileImage = extractImageUrl(image);
      }
    }

    const postUrl = `https://www.linkedin.com/feed/update/${activityUrn}/`;

    // Extract post creation timestamp from activity URN (Snowflake-like ID)
    const postedAt = extractTimestampFromUrn(activityUrn);

    posts.push({
      postUrn: activityUrn,
      text,
      authorName,
      authorHeadline,
      authorProfileImage,
      postUrl,
      postedAt,
      savedAt: null, // LinkedIn doesn't expose save timestamp
    });
  }

  return posts;
}
