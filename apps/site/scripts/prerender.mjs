// 构建期静态预渲染 + SEO/GEO 头部注入。
// 输出两份完整可被爬虫直接读取的静态 HTML：
//   dist/index.html      —— 简体中文（根路径 /）
//   dist/en/index.html   —— English   （/en/）
// 客户端再对这份 HTML 做 hydrate，切换语言通过真实链接跳转到对应 URL。

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE_URL = (process.env.SITE_URL ?? "https://jacksongao188.github.io/Photrail").replace(
  /\/$/,
  "",
);
const SITE_ORIGIN = new URL(SITE_URL).origin;
const OG_IMAGE = `${SITE_URL}/og-image.png`;
const REPO_URL = "https://github.com/JacksonGao188/Photrail";

const PAGES = [
  {
    locale: "zh-CN",
    out: "dist/index.html",
    path: "/",
    lang: "zh-CN",
    ogLocale: "zh_CN",
    ogLocaleAlt: "en_US",
  },
  {
    locale: "en",
    out: "dist/en/index.html",
    path: "/en/",
    lang: "en",
    ogLocale: "en_US",
    ogLocaleAlt: "zh_CN",
  },
];

function pathFor(locale) {
  return locale === "en" ? "/en/" : "/";
}

function pageUrl(locale) {
  return `${SITE_URL}${pathFor(locale)}`;
}

const { render, CONTENT } = await import(
  pathToFileURL(resolve(root, ".ssr/entry-server.js")).href
);
const template = readFileSync(resolve(root, "dist/index.html"), "utf8");

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function jsonForScript(value) {
  // 避免 </script> 提前闭合
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function absoluteUrl(pathOrUrl) {
  if (/^https?:\/\//.test(pathOrUrl)) return pathOrUrl;
  if (pathOrUrl.startsWith("/")) return `${SITE_ORIGIN}${pathOrUrl}`;
  return `${SITE_URL}/${pathOrUrl.replace(/^\.?\//, "")}`;
}

function buildJsonLd(locale, content, currentUrl) {
  const orgId = `${SITE_URL}/#organization`;
  const siteId = `${SITE_URL}/#website`;
  const appId = `${SITE_URL}/#software`;
  const screenshots = content.showcase.items.map((item) => absoluteUrl(item.image));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: "Photrail",
        alternateName: "影迹",
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/favicon.svg`,
        sameAs: [REPO_URL],
      },
      {
        "@type": "WebSite",
        "@id": siteId,
        name: "Photrail",
        alternateName: "影迹",
        url: currentUrl,
        inLanguage: locale,
        description: content.meta.description,
        publisher: { "@id": orgId },
      },
      {
        "@type": "SoftwareApplication",
        "@id": appId,
        name: "Photrail",
        alternateName: "影迹",
        applicationCategory: "TravelApplication",
        operatingSystem: "Web",
        url: `${SITE_URL}/`,
        description: content.meta.description,
        inLanguage: ["zh-CN", "en"],
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        license: "https://opensource.org/license/mit",
        sameAs: [REPO_URL],
        softwareRequirements: "Docker Desktop, Node.js 22+, pnpm",
        featureList: content.features.items.map((item) => `${item.title}: ${item.body}`),
        screenshot: screenshots,
        image: OG_IMAGE,
      },
      {
        "@type": "FAQPage",
        "@id": `${currentUrl}#faq`,
        inLanguage: locale,
        mainEntity: content.faq.items.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
    ],
  };
}

function buildHead(page, content) {
  const currentUrl = pageUrl(page.locale);
  const title = escapeHtml(content.meta.title);
  const description = escapeHtml(content.meta.description);
  const jsonLd = jsonForScript(buildJsonLd(page.locale, content, currentUrl));

  return [
    `<link rel="preload" as="image" href="${content.hero.image}" fetchpriority="high" />`,
    `<meta name="description" content="${description}" />`,
    `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    `<meta name="author" content="Photrail" />`,
    `<link rel="canonical" href="${currentUrl}" />`,
    `<link rel="alternate" hreflang="zh-CN" href="${pageUrl("zh-CN")}" />`,
    `<link rel="alternate" hreflang="en" href="${pageUrl("en")}" />`,
    `<link rel="alternate" hreflang="x-default" href="${pageUrl("zh-CN")}" />`,
    `<link rel="sitemap" type="application/xml" href="${SITE_URL}/sitemap.xml" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Photrail" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${currentUrl}" />`,
    `<meta property="og:locale" content="${page.ogLocale}" />`,
    `<meta property="og:locale:alternate" content="${page.ogLocaleAlt}" />`,
    `<meta property="og:image" content="${OG_IMAGE}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${title}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${OG_IMAGE}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join("\n    ");
}

for (const page of PAGES) {
  const content = CONTENT[page.locale];
  const appHtml = render(page.locale);

  let html = template;
  html = html.replace(/<html lang="[^"]*">/, `<html lang="${page.lang}">`);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(content.meta.title)}</title>`);
  html = html.replace("</head>", `    ${buildHead(page, content)}\n  </head>`);
  html = html.replace('<div id="root"></div>', `<div id="root">${appHtml}</div>`);

  const outPath = resolve(root, page.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, html);
  console.log(`prerendered ${page.locale} -> ${page.out} (${html.length} bytes)`);
}

// 清理临时的 SSR 构建产物
rmSync(resolve(root, ".ssr"), { recursive: true, force: true });
