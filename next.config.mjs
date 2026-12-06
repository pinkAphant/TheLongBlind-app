import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function readPkgVersion(pkgName) {
  try {
    const raw = readFileSync(
      resolve(process.cwd(), "node_modules", pkgName, "package.json"),
      "utf8",
    );
    return JSON.parse(raw).version ?? "";
  } catch {
    return "";
  }
}

const SINGLETON_PACKAGES = [
  "react",
  "react-dom",
  "three",
  "@react-three/fiber",
  "@react-three/drei",
  "@react-three/rapier",
  "@react-three/uikit",
  "@pmndrs/uikit",
  "@preact/signals-core",
  "@dimforge/rapier3d-compat",
  "@pinkaphant/ecctrl",
  "@khr3/core",
  "@khr3/body",
  "koota",
  "zustand",
];

const turbopackAliases = Object.fromEntries(
  SINGLETON_PACKAGES.map((pkg) => [pkg, `./node_modules/${pkg}`]),
);

const webpackAliases = Object.fromEntries(
  SINGLETON_PACKAGES.map((pkg) => [
    pkg,
    resolve(process.cwd(), "node_modules", pkg),
  ]),
);

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_MOTELY_WASM: readPkgVersion("motely-wasm"),
    NEXT_PUBLIC_JAML_UI: readPkgVersion("jaml-ui"),
  },
  serverExternalPackages: ["motely-wasm"],
  transpilePackages: [
    "@pinkaphant/kolmo",
    "@pinkaphant/ecctrl",
    "@khr3/core",
    "@khr3/roads",
    "@khr3/c12",
    "@khr3/body",
    "@khr3/launchers",
    "@react-three/fiber",
    "@react-three/drei",
    "@react-three/rapier",
    "@react-three/uikit",
    "@pmndrs/uikit",
    "jaml-ui",
  ],
  turbopack: {
    root: process.cwd(),
    resolveAlias: turbopackAliases,
  },
  webpack: (config, { isServer }) => {
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
      ...webpackAliases,
    };
    if (!isServer) {
      config.resolve.fallback = {
        ...(config.resolve.fallback ?? {}),
        fs: false,
        path: false,
        crypto: false,
      };
    }
    return config;
  },
  async headers() {
    return [
      {
        source: "/:path*.wasm",
        headers: [
          {
            key: "Content-Type",
            value: "application/wasm",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
