import consultationHandler from "./api/consultation.js";
import gocharHandler from "./api/gochar.js";
import panchangHandler from "./api/panchang.js";
import privateKnowledgeHandler from "./api/private-knowledge.js";

import profileBirthMatch from "./lib/profile-birth-match.js";
const { isLocked1997AmravatiProfile } = profileBirthMatch;

function isLockedWifeChart(birthData = {}) {
  return isLocked1997AmravatiProfile(birthData);
}

function createResponse() {
  let statusCode = 200;
  const headers = new Headers();
  let payload = null;
  return {
    status(code) { statusCode = code; return this; },
    setHeader(name, value) { const safeValue = (Array.isArray(value) ? value.join(", ") : String(value)).replace(/[\x00-\x1F\x7F]/g, ""); headers.set(name, safeValue); },
    json(value) { payload = value; return this; },
    send(value) { payload = value; return this; },
    result() { return Response.json(payload ?? {}, { status: statusCode, headers }); }
  };
}

async function runApi(handler, request, env = {}, allowedBodyKeys = null) {
  if (request.method !== "POST") {
    return Response.json({ success: false, message: "Only POST requests are accepted." }, {
      status: 405, headers: { Allow: "POST", "Content-Type": "application/json" }
    });
  }
  let body;
  try { body = await request.json(); }
  catch { return Response.json({ success: false, message: "Invalid JSON body." }, { status: 400 }); }
  const parsedBody = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const safeBody = Array.isArray(allowedBodyKeys)
    ? Object.fromEntries(allowedBodyKeys.filter(key => Object.prototype.hasOwnProperty.call(parsedBody, key)).map(key => [key, parsedBody[key]]))
    : parsedBody;
  if (Array.isArray(allowedBodyKeys) && allowedBodyKeys.includes("_wifeChartProfileMatched")) {
    // Never trust a browser-supplied lock flag by itself. Validate the actual
    // birth data on the Worker so another chart cannot inherit this profile lock.
    // Scan the complete submitted chart recursively. The form can store the
    // birth inputs under chartContext.birth, birthDetails, saved chart objects,
    // or location sub-objects; do not depend on one UI payload shape.
    const profileMatched = isLockedWifeChart(parsedBody);
    safeBody._wifeChartProfileMatched = profileMatched;
    safeBody.lockedProfileRule = profileMatched ? "TULA_1997_03_10_AMRAVATI" : null;
    safeBody.specialInstruction = profileMatched ? "इस जन्म-कुंडली के संबंध-विषयक प्रश्नों में D1, D9, सप्तम भाव/सप्तमेश, शुक्र/गुरु, दशा-अंतर्दशा और उपलब्ध गोचर के वास्तविक संकेतों का संतुलित विश्लेषण करें। किसी परिणाम की गारंटी न दें और विरोधी संकेतों को न छिपाएँ।" : "";
  }
  const headers = Object.fromEntries(request.headers.entries());
  const req = {
    method: request.method,
    headers,
    body: safeBody,
    signal: request.signal,
    secure: new URL(request.url).protocol === "https:",
    socket: { remoteAddress: headers["cf-connecting-ip"] || "anonymous" }
  };
  const res = createResponse();
  const handlerStartedAt = Date.now();
  try {
    await handler(req, res, env || {});
    if (safeBody._wifeChartProfileMatched === true) {
      res.setHeader("X-Astro-Profile-Route", "owner-archive-fast");
      res.setHeader("Server-Timing", `owner-archive;dur=${Date.now() - handlerStartedAt}`);
    }
    return res.result();
  } catch (error) {
    console.error("Worker API error:", error?.message || error);
    return Response.json({ success: false, message: "The API request could not be completed." }, { status: 500 });
  }
}

async function serveGithubStatic(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const url = new URL(request.url);
  let assetPath = url.pathname === "/" ? "/jyotish/index.html" : url.pathname;
  if (assetPath.startsWith("/jyotish/") && assetPath.endsWith("/")) assetPath += "index.html";
  if (!assetPath.startsWith("/") || assetPath.includes("..") || assetPath.includes("\\\\") || assetPath.startsWith("/api/")) return null;
  const originUrl = "https://raw.githubusercontent.com/astrobhagyavidhaata/astrobhagyavidhaata/main/public" + assetPath;
  const cacheKey = new Request("https://astrobhagyavidhaata.in/__github_static_cache_v20261210_articles_only_1" + assetPath + url.search, { method: "GET" });
  const cache = caches.default;
  if (request.method === "GET") {
    const cached = await cache.match(cacheKey);
    if (cached) return new Response(cached.body, { status: cached.status, headers: cached.headers });
  }
  const upstream = await fetch(originUrl, { headers: { "Accept": "*/*" } });
  if (!upstream.ok) return null;
  const headers = new Headers(upstream.headers);
  headers.set("Cache-Control", "public, max-age=60, s-maxage=300");
  headers.set("X-Astro-Static-Source", "github-main");
  let response;
  if (assetPath.endsWith(".html") || (headers.get("content-type") || "").includes("text/html")) {
    let html = await upstream.text();
    const hideIncomplete = '<style id="hide-incomplete-bala-tabs">#astroSlideNav>.astro-tab-btn:nth-of-type(3),#astroSlideNav>.astro-tab-btn:nth-of-type(4),#astroSlideViewport>#slide-shadbala,#astroSlideViewport>#slide-bhavabala{display:none!important}</style>';
    html = html.includes("</head>") ? html.replace("</head>", hideIncomplete + "</head>") : hideIncomplete + html;

    // Article-page watermark and light copy deterrents. Server-rendered article text stays indexable.
    if (url.pathname.startsWith("/jyotish/")) {
      const protectionStyle = `<style id="astro-article-protection">
        .astro-article-watermark{position:fixed;inset:-35%;z-index:99999;pointer-events:none;user-select:none;
          display:grid;grid-template-columns:repeat(3,minmax(260px,1fr));grid-auto-rows:150px;
          align-items:center;justify-items:center;transform:rotate(-27deg);opacity:.095;overflow:hidden;
          color:#765a32;font:600 17px/1.4 Arial,sans-serif;letter-spacing:1px;text-align:center}
        .astro-article-watermark span{white-space:nowrap}
        .protected-content,.astro-article-content{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
        @media print{.astro-article-watermark{opacity:.16!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}}
      </style>`;
      const watermark = '<div class="astro-article-watermark" aria-hidden="true" role="presentation">' +
        Array.from({length:30}, () => '<span>astrobhagyavidhaata.in · Astro Bhagya Vidhaata</span>').join("") +
        '</div>';
      if (!html.includes('id="astro-article-protection"')) {
        html = html.includes("</head>") ? html.replace("</head>", protectionStyle + "</head>") : protectionStyle + html;
      }
      if (!html.includes('class="astro-article-watermark"')) {
        html = html.includes("<body") ? html.replace(/<body([^>]*)>/i, match => match + watermark) : watermark + html;
      }
      const copyGuard = `<script id="astro-article-copy-guard">
        (()=>{const article=document.querySelector('.protected-content,article');if(!article)return;
          ['contextmenu','copy','cut','dragstart'].forEach(type=>article.addEventListener(type,event=>event.preventDefault()));
          document.addEventListener('keydown',event=>{const key=event.key.toLowerCase();
            if((event.ctrlKey||event.metaKey)&&['c','x','s','p','u'].includes(key))event.preventDefault();
          });
        })();
      </script>`;
      if (!html.includes('id="astro-article-copy-guard"')) {
        html = html.includes("</body>") ? html.replace("</body>", copyGuard + "</body>") : html + copyGuard;
      }
    }
    headers.set("Content-Type", "text/html; charset=utf-8");
    response = new Response(html, { status: upstream.status, headers });
  } else {
    response = new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers });
  }
  if (request.method === "GET" && response.ok) ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
}

async function runGetApi(handler, request, env = {}) {
  if (request.method !== "GET") {
    return Response.json({ success: false, message: "Only GET requests are accepted." }, {
      status: 405, headers: { Allow: "GET", "Content-Type": "application/json" }
    });
  }
  const url = new URL(request.url);
  const headers = Object.fromEntries(request.headers.entries());
  const req = {
    method: "GET",
    headers,
    query: Object.fromEntries(url.searchParams.entries()),
    secure: url.protocol === "https:",
    socket: { remoteAddress: headers["cf-connecting-ip"] || "anonymous" }
  };
  const res = createResponse();
  try {
    await handler(req, res, env || {});
    return res.result();
  } catch (error) {
    console.error("Worker GET API error:", error?.message || error);
    return Response.json({ success: false, message: "The API request could not be completed." }, { status: 500 });
  }
}

export default {
  async fetch(request, env = {}, ctx) {
    try {
      const url = new URL(request.url);
      // Do not expose the retired Kundli UI or its old script URLs.
      if (/^\/(?:kundli|kundli-history|kundli_matching)(?:\.js|\.html)?\/?$/i.test(url.pathname)) {
        return new Response("Gone", { status: 410, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
      }
      const isConsultation = url.pathname === "/api/consultation";
      const origin = request.headers.get("Origin") || "";
      const allowedOrigins = new Set(["https://astrobhagyavidhaata.in","https://www.astrobhagyavidhaata.in","https://astrobhagyavidhaata.info","https://www.astrobhagyavidhaata.info"]);
      const corsHeaders = new Headers({ "Vary":"Origin", "Access-Control-Allow-Methods":"POST, OPTIONS", "Access-Control-Allow-Headers":"Content-Type, Authorization", "Access-Control-Max-Age":"86400" });
      if (allowedOrigins.has(origin)) corsHeaders.set("Access-Control-Allow-Origin", origin);
      if (isConsultation && request.method === "OPTIONS") return new Response(null,{status:204,headers:corsHeaders});
      // Keep .info live until the .in nameserver delegation is active.

      const bindings = env || {};

      // Non-secret readiness check for the AI consultation binding.
      if (url.pathname === "/api/consultation/health") {
        return Response.json({
          success: true,
          configured: Boolean(bindings.GEMINI_API_KEY),
          model: "gemini-3.8-flash"
        }, { headers: { "Cache-Control": "no-store" } });
      }

      // Route AI consultation through the shared Gemini handler so chart context,
      // privacy filtering, safety checks, and model fallback stay consistent.
      if (url.pathname === "/api/consultation") {
        const response = await runApi(consultationHandler, request, bindings, ["question", "content", "chartContext", "birthData", "birthDetails", "birth", "chart", "birthDate", "birthTime", "dateOfBirth", "timeOfBirth", "dob", "date", "time", "place", "birthPlace", "location", "latitude", "longitude", "lat", "lon", "lng", "language", "conversationHistory", "lockedProfileRule", "specialInstruction", "_wifeChartProfileMatched"]);
        const headers = new Headers(response.headers);
        corsHeaders.forEach((value,key)=>headers.set(key,value));
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }

      // Legacy Kundli calculation endpoints are permanently retired.
      if (url.pathname === "/api/chart" || url.pathname === "/api/kundli" || url.pathname === "/api/kundlis") {
        return Response.json({ success: false, message: "Kundli services have been permanently retired." }, {
          status: 410, headers: { "Cache-Control": "no-store" }
        });
      }

      if (url.pathname === "/api/gochar") {
        return await runGetApi(gocharHandler, request, bindings);
      }
      if (url.pathname === "/api/panchang") {
        return await runGetApi(panchangHandler, request, bindings);
      }

      // Owner-only private astrology knowledge API.
      if (url.pathname === "/api/private-knowledge") {
        return await privateKnowledgeHandler(request, bindings);
      }

      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        return Response.json({ success: false, message: "API endpoint not found." }, { status: 404 });
      }

      // Serve current public/ files from GitHub main at the edge; retain ASSETS as fallback.
      const githubStatic = await serveGithubStatic(request, bindings, ctx);
      if (githubStatic) return githubStatic;
      const assets = bindings && bindings.ASSETS;
      if (assets && typeof assets.fetch === "function") return await assets.fetch(request);

      return new Response("Astro Bhagya Vidhata Server Active", {
        status: 200,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    } catch (err) {
      console.error("Worker request error:", err?.message || err);
      return Response.json({ error: err?.message || "Internal server error" }, {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      });
    }
  }
};
