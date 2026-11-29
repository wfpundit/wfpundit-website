const ALLOWED_INTERESTS = new Set([
  "wsl",
  "uwcl",
  "nwsl",
  "liga-f",
  "bundesliga-women",
  "serie-a-women",
  "women-championship",
  "international",
  "transfers",
  "match-reports",
  "analysis-interviews"
]);

async function addNewsletterColumnIfMissing(env, column, definition) {
  try {
    await env.DB.prepare(`
      ALTER TABLE newsletter_subscribers
      ADD COLUMN ${column} ${definition}
    `).run();
  } catch (error) {
    const message = String(error?.message || error).toLowerCase();
    if (!message.includes("duplicate column")) throw error;
  }
}

export async function ensureNewsletterSubscribersTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      account_id INTEGER,
      first_name TEXT NOT NULL DEFAULT '',
      account_type TEXT NOT NULL DEFAULT 'guest',
      all_news INTEGER NOT NULL DEFAULT 1,
      story_alerts INTEGER NOT NULL DEFAULT 1,
      weekly_digest INTEGER NOT NULL DEFAULT 1,
      interests_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'active',
      paused_until TEXT,
      consent_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      unsubscribed_at TEXT
    )
  `).run();

  // Safely add preference fields to older installations without deleting
  // subscriber records or resetting any values already stored.
  await addNewsletterColumnIfMissing(env, "account_id", "INTEGER");
  await addNewsletterColumnIfMissing(env, "first_name", "TEXT NOT NULL DEFAULT ''");
  await addNewsletterColumnIfMissing(env, "account_type", "TEXT NOT NULL DEFAULT 'guest'");
  await addNewsletterColumnIfMissing(env, "all_news", "INTEGER NOT NULL DEFAULT 1");
  await addNewsletterColumnIfMissing(env, "story_alerts", "INTEGER NOT NULL DEFAULT 1");
  await addNewsletterColumnIfMissing(env, "weekly_digest", "INTEGER NOT NULL DEFAULT 1");
  await addNewsletterColumnIfMissing(env, "interests_json", "TEXT NOT NULL DEFAULT '[]'");
  await addNewsletterColumnIfMissing(env, "status", "TEXT NOT NULL DEFAULT 'active'");
  await addNewsletterColumnIfMissing(env, "paused_until", "TEXT");
  await addNewsletterColumnIfMissing(env, "consent_at", "TEXT NOT NULL DEFAULT ''");
  await addNewsletterColumnIfMissing(env, "created_at", "TEXT NOT NULL DEFAULT ''");
  await addNewsletterColumnIfMissing(env, "updated_at", "TEXT NOT NULL DEFAULT ''");
  await addNewsletterColumnIfMissing(env, "unsubscribed_at", "TEXT");

  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS newsletter_subscribers_status_idx
    ON newsletter_subscribers(status)
  `).run();

  await env.DB.prepare(`
    CREATE INDEX IF NOT EXISTS newsletter_subscribers_account_idx
    ON newsletter_subscribers(account_id)
  `).run();
}


const SHARED_NEWSLETTER_INTERESTS = {
  "wsl": {
    "competitions": [
      "Women's Super League"
    ],
    "topics": []
  },
  "uwcl": {
    "competitions": [
      "Women's Champions League"
    ],
    "topics": []
  },
  "nwsl": {
    "competitions": [
      "NWSL"
    ],
    "topics": []
  },
  "liga-f": {
    "competitions": [
      "Liga F"
    ],
    "topics": []
  },
  "bundesliga-women": {
    "competitions": [
      "Bundesliga Women"
    ],
    "topics": []
  },
  "serie-a-women": {
    "competitions": [
      "Serie A Femminile"
    ],
    "topics": []
  },
  "women-championship": {
    "competitions": [
      "Women's Championship"
    ],
    "topics": []
  },
  "international": {
    "competitions": [
      "International Football",
      "European Championships"
    ],
    "topics": [
      "International Football"
    ]
  },
  "transfers": {
    "competitions": [],
    "topics": [
      "Transfers"
    ]
  },
  "match-reports": {
    "competitions": [],
    "topics": [
      "Match Reports"
    ]
  },
  "analysis-interviews": {
    "competitions": [],
    "topics": [
      "Analysis",
      "Player Interviews"
    ]
  }
};

const SHARED_READING_VALUES = [...new Set(
  Object.values(SHARED_NEWSLETTER_INTERESTS)
    .flatMap(item => [...item.competitions, ...item.topics])
)];

export function newsletterInterestsFromReading(competitions = [], topics = []) {
  const selectedCompetitions = new Set(competitions);
  const selectedTopics = new Set(topics);
  return Object.entries(SHARED_NEWSLETTER_INTERESTS)
    .filter(([, values]) =>
      values.competitions.some(value => selectedCompetitions.has(value)) ||
      values.topics.some(value => selectedTopics.has(value))
    )
    .map(([key]) => key);
}

export async function syncNewsletterFromReadingPreferences(env, userId, email, competitions = [], topics = []) {
  const interests = newsletterInterestsFromReading(competitions, topics);
  await env.DB.prepare(`
    UPDATE newsletter_subscribers
    SET all_news = ?, interests_json = ?, updated_at = ?
    WHERE account_id = ? OR lower(email) = lower(?)
  `).bind(
    interests.length ? 0 : 1,
    JSON.stringify(interests),
    new Date().toISOString(),
    userId,
    String(email || "").trim()
  ).run();
}

export async function syncReadingFromNewsletterPreferences(env, userId, interests = []) {
  const current = await env.DB.prepare(`
    SELECT favourite_competitions, favourite_clubs, favourite_topics
    FROM reading_preferences
    WHERE user_id = ?
  `).bind(userId).first();

  const competitions = (() => {
    try { return JSON.parse(current?.favourite_competitions || "[]"); } catch { return []; }
  })();
  const clubs = (() => {
    try { return JSON.parse(current?.favourite_clubs || "[]"); } catch { return []; }
  })();
  const topics = (() => {
    try { return JSON.parse(current?.favourite_topics || "[]"); } catch { return []; }
  })();

  const keepUnshared = values => values.filter(value => !SHARED_READING_VALUES.includes(value));
  const nextCompetitions = new Set(keepUnshared(competitions));
  const nextTopics = new Set(keepUnshared(topics));

  for (const key of interests) {
    const values = SHARED_NEWSLETTER_INTERESTS[key];
    if (!values) continue;
    values.competitions.forEach(value => nextCompetitions.add(value));
    values.topics.forEach(value => nextTopics.add(value));
  }

  await env.DB.prepare(`
    INSERT INTO reading_preferences (
      user_id, favourite_competitions, favourite_clubs, favourite_topics, updated_at
    )
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      favourite_competitions = excluded.favourite_competitions,
      favourite_clubs = excluded.favourite_clubs,
      favourite_topics = excluded.favourite_topics,
      updated_at = CURRENT_TIMESTAMP
  `).bind(
    userId,
    JSON.stringify([...nextCompetitions]),
    JSON.stringify(clubs),
    JSON.stringify([...nextTopics])
  ).run();
}

export function normalizeNewsletterPreferences(data = {}) {
  const allNews = data.allNews !== false;
  const rawInterests = Array.isArray(data.interests) ? data.interests : [];
  const interests = [...new Set(rawInterests
    .filter(value => typeof value === "string")
    .map(value => value.trim().toLowerCase())
    .filter(value => ALLOWED_INTERESTS.has(value)))];

  if (!allNews && interests.length === 0) {
    return {
      valid: false,
      error: "Choose at least one interest, or select All Women's Football News."
    };
  }

  if (rawInterests.length > ALLOWED_INTERESTS.size) {
    return {
      valid: false,
      error: "Too many interests were selected."
    };
  }

  return {
    valid: true,
    allNews,
    interests: allNews ? [] : interests,
    storyAlerts: data.storyAlerts !== false,
    weeklyDigest: data.weeklyDigest !== false
  };
}


const INTEREST_TERMS = {
  "wsl": ["wsl", "women's super league", "barclays women's super league"],
  "uwcl": ["uwcl", "women's champions league", "champions league"],
  "nwsl": ["nwsl", "national women's soccer league"],
  "liga-f": ["liga f", "liga-f", "spanish league"],
  "bundesliga-women": ["frauen-bundesliga", "bundesliga women", "women's bundesliga", "google pixel frauen"],
  "serie-a-women": ["serie a women", "serie a femminile", "italian women's league"],
  "women-championship": ["women's championship", "women championship", "wsl championship"],
  "international": ["international", "world cup", "euro", "olympics", "national team", "nations league"],
  "transfers": ["transfer", "signing", "joins", "joined", "loan", "contract extension", "departure"],
  "match-reports": ["match report", "full-time", "full time", "reaction", "match recap", "result"],
  "analysis-interviews": ["analysis", "interview", "exclusive", "tactical", "opinion", "feature", "explained"]
};

function searchableArticleText(article = {}) {
  return [
    article.category,
    article.competition,
    article.league,
    article.title,
    article.summary,
    article.content,
    article.tags
  ].flatMap(value => Array.isArray(value) ? value : [value || ""])
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesNewsletterArticle(preferences = {}, article = {}) {
  if (preferences.allNews === true || Number(preferences.all_news) === 1) return true;

  let interests = preferences.interests;
  if (typeof interests === "string") {
    try { interests = JSON.parse(interests); } catch { interests = []; }
  }
  if (!Array.isArray(interests) || interests.length === 0) return false;

  const haystack = searchableArticleText(article);
  if (!haystack) return false;

  return interests.some(value => {
    const key = String(value || "").trim().toLowerCase();
    const terms = INTEREST_TERMS[key] || [];
    return terms.some(term => {
      const normalized = term.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      return normalized && (" " + haystack + " ").includes(" " + normalized + " ");
    });
  });
}


const READING_PREFERENCE_TERMS = {
  "Breaking News": ["breaking news", "breaking"],
  "Player News": ["player news", "player update"],
  "Injury Updates": ["injury", "injured", "fitness update", "ruled out", "returns from injury"],
  "Academy Football": ["academy", "youth team", "youth football"],
  "Awards": ["award", "player of the month", "team of the year"],
  "Analysis": ["analysis", "tactical", "explained", "opinion"],
  "Player Interviews": ["interview", "speaks", "said", "exclusive"],
  "Première Ligue": ["premiere ligue", "division 1 feminine", "d1 arkema"],
  "Serie A Femminile": ["serie a femminile", "serie a women", "italian women's league"],
  "Bundesliga Women": ["bundesliga women", "frauen bundesliga", "google pixel frauen"],
  "European Championships": ["european championships", "women's euros", "uefa women's euro", "euro 2025", "euro 2029"]
};

function normalizeSearchPhrase(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesReadingPreferences(preferences = {}, article = {}) {
  const readList = value => {
    if (Array.isArray(value)) return value;
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const competitions = readList(preferences.competitions);
  const topics = readList(preferences.topics);
  const clubs = readList(preferences.clubs);
  if (!competitions.length && !topics.length && !clubs.length) return false;

  const newsletterKeys = newsletterInterestsFromReading(competitions, topics);
  if (newsletterKeys.length && matchesNewsletterArticle({
    all_news: 0,
    interests: newsletterKeys
  }, article)) return true;

  const haystack = " " + searchableArticleText(article) + " ";
  const selected = [...competitions, ...topics, ...clubs];

  return selected.some(value => {
    const label = String(value || "").trim();
    const terms = READING_PREFERENCE_TERMS[label] || [label];
    return terms.some(term => {
      const normalized = normalizeSearchPhrase(term);
      return normalized && haystack.includes(" " + normalized + " ");
    });
  });
}

export async function saveNewsletterSubscription(env, details) {
  await ensureNewsletterSubscribersTable(env);

  const now = new Date().toISOString();
  const accountId = Number.isSafeInteger(Number(details.accountId))
    && Number(details.accountId) > 0
    ? Number(details.accountId)
    : null;

  await env.DB.prepare(`
    INSERT INTO newsletter_subscribers (
      email,
      account_id,
      first_name,
      account_type,
      all_news,
      story_alerts,
      weekly_digest,
      interests_json,
      status,
      consent_at,
      created_at,
      updated_at,
      unsubscribed_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, NULL)
    ON CONFLICT(email) DO UPDATE SET
      account_id = COALESCE(excluded.account_id, newsletter_subscribers.account_id),
      first_name = excluded.first_name,
      account_type = CASE
        WHEN COALESCE(excluded.account_id, newsletter_subscribers.account_id) IS NULL
        THEN 'guest' ELSE 'registered' END,
      all_news = excluded.all_news,
      story_alerts = excluded.story_alerts,
      weekly_digest = excluded.weekly_digest,
      interests_json = excluded.interests_json,
      status = 'active',
      consent_at = excluded.consent_at,
      updated_at = excluded.updated_at,
      unsubscribed_at = NULL
  `).bind(
    String(details.email).trim().toLowerCase(),
    accountId,
    String(details.firstName || "Reader").slice(0, 80),
    accountId ? "registered" : "guest",
    Number(details.preferences.allNews),
    Number(details.preferences.storyAlerts),
    Number(details.preferences.weeklyDigest),
    JSON.stringify(details.preferences.interests),
    now,
    now,
    now
  ).run();
}

export async function markNewsletterUnsubscribed(env, email) {
  await ensureNewsletterSubscribersTable(env);
  await env.DB.prepare(`
    UPDATE newsletter_subscribers
    SET status = 'unsubscribed',
        unsubscribed_at = ?,
        updated_at = ?
    WHERE email = ?
  `).bind(
    new Date().toISOString(),
    new Date().toISOString(),
    String(email || "").trim().toLowerCase()
  ).run();
}
