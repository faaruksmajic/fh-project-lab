import type { NextConfig } from "next";

// PDF rendering reads fonts and the logo from disk at runtime, so they must be
// traced into every serverless function that can render a PDF.
// pdfkit (used by @react-pdf) loads its built-in font metrics with a dynamic require,
// which the tracer cannot follow, so those files are listed explicitly too.
const pdfAssets = [
  "./src/pdf/fonts/**/*",
  "./src/pdf/assets/**/*",
  "./node_modules/pdfkit/js/standard-fonts/**/*",
  // pdf-parse (reading the number out of earlier invoice PDFs) requires its pdf.js build by a
  // version-built path, which the tracer cannot follow either.
  "./node_modules/pdf-parse/lib/pdf.js/v1.10.100/build/**/*",
];

// The stamp and signature PNGs are read from disk by /api/pecati.
const stampAssets = ["./src/assets/pecati/**/*"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "pdf-parse"],
  // The history import uploads the old register through a server action;
  // the service rejects anything over 5 MB, so the framework must let that much through.
  experimental: {
    serverActions: { bodySizeLimit: "5mb" },
  },
  outputFileTracingIncludes: {
    "/**/*": pdfAssets,
    "/api/pecati/**/*": stampAssets,
  },
};

export default nextConfig;
