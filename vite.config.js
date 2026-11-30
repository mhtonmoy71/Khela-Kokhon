import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false, // রেজিস্ট্রেশন main.jsx-এ: নিজে থেকে হালনাগাদ
      includeAssets: ["icon-192x192.png", "icon-512x512.png"],
      manifest: {
        name: "খেলা কখন?",
        short_name: "খেলা কখন",
        description: "ফুটবলের লাইভ স্কোর, প্রেডিকশন আর কুইজ; সাথে লোকাল ও বিশ্ববিদ্যালয়ের ক্রিকেট টুর্নামেন্টের বল ধরে লাইভ স্কোরিং, বাংলায়",
        id: "/",
        categories: ["sports"],
        lang: "bn",
        start_url: "/",
        display: "standalone",
        background_color: "#064e3b",
        theme_color: "#064e3b",
        orientation: "portrait",
        icons: [
          { src: "/icon-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          // অ্যান্ড্রয়েডের গোল/স্কয়ার্কল আইকনে কিনারা না কাটতে: লোগো নিরাপদ এলাকার ভেতরে
          { src: "/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          // নোটিফিকেশনের ছোট আইকনের জন্য: শুধু সাদা, পেছন স্বচ্ছ
          { src: "/icon-mono-512.png?v=4", sizes: "512x512", type: "image/png", purpose: "monochrome" },
        ],
        // আইকন চেপে ধরলে সরাসরি এই পাতাগুলো
        shortcuts: [
          { name: "আজকের ম্যাচ", short_name: "ম্যাচ", url: "/", icons: [{ src: "/shortcuts/matches.png", sizes: "96x96", type: "image/png" }] },
          { name: "প্রেডিকশন", short_name: "প্রেডিকশন", url: "/predict", icons: [{ src: "/shortcuts/predict.png", sizes: "96x96", type: "image/png" }] },
          { name: "দৈনিক কুইজ", short_name: "কুইজ", url: "/quiz/daily", icons: [{ src: "/shortcuts/quiz.png", sizes: "96x96", type: "image/png" }] },
          { name: "বাংলাদেশ দল", short_name: "বাংলাদেশ", url: "/bangladesh", icons: [{ src: "/shortcuts/bangladesh.png", sizes: "96x96", type: "image/png" }] },
        ],
        screenshots: [
          { src: "/screenshots/phone-1.jpg", sizes: "1080x1920", type: "image/jpeg", form_factor: "narrow", label: "আজকের সব খেলা, বাংলাদেশ সময়ে" },
          { src: "/screenshots/phone-2.jpg", sizes: "1080x1920", type: "image/jpeg", form_factor: "narrow", label: "বাংলায় ম্যাচ রিপোর্ট" },
          { src: "/screenshots/phone-3.jpg", sizes: "1080x1920", type: "image/jpeg", form_factor: "narrow", label: "লাইভ পয়েন্ট টেবিল" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /^\/widget\//],
        skipWaiting: true,   // নতুন সংস্করণ অপেক্ষায় না থেকে সাথে সাথে চালু
        clientsClaim: true,
        importScripts: ["/push-sw.js?v=7"],
        runtimeCaching: [
          {
            // খেলার তথ্য (Supabase থেকে পড়া): নেট থাকলে সবসময় নতুন, না থাকলে শেষবার দেখা তথ্য
            urlPattern: ({ url, request }) => request.method === "GET" && url.hostname.endsWith(".supabase.co") && url.pathname.startsWith("/rest/v1/"),
            handler: "NetworkFirst",
            options: { cacheName: "data", networkTimeoutSeconds: 6, expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 3 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // ছোট করা লোগো/ছবি (/api/img): একবার এলে ফোনেই থাকে, পরের বার নেট ছাড়াই সাথে সাথে
            urlPattern: ({ url }) => url.origin === self.location.origin && url.pathname === "/api/img",
            handler: "CacheFirst",
            options: { cacheName: "img", expiration: { maxEntries: 1500, maxAgeSeconds: 60 * 60 * 24 * 60 }, cacheableResponse: { statuses: [200] } },
          },
          {
            urlPattern: /^https:\/\/crests\.football-data\.org\/.*/i,
            handler: "CacheFirst",
            options: { cacheName: "crests", expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: "CacheFirst",
            options: { cacheName: "fonts", expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
    }),
  ],
  build: {
    outDir: "dist", sourcemap: false,
    // React আর Supabase আলাদা ফাইলে: এগুলো কালেভদ্রে বদলায়, তাই প্রতিবার আপডেটে ফোনে আবার নামাতে হয় না
    // পোর্টালের উইজেট আলাদা হালকা পাতা (মূল অ্যাপের কোড ছাড়া): /widget/live.html আর সাজানোর পাতা /widget/
    rollupOptions: { input: { main: "index.html", widget: "widget/live.html", widgetConfig: "widget/index.html" }, output: { manualChunks: (id) => (id.includes("node_modules/react") || id.includes("node_modules/scheduler") ? "react" : id.includes("node_modules/@supabase") ? "supabase" : undefined) } },
  },
  // কোন সংস্করণ চলছে (হালনাগাদ যাচাইয়ের জন্য)
  define: { __BUILD__: JSON.stringify(new Date().toISOString()) },
});
