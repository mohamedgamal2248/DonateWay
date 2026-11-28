import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DonateWay - DonateWay",
    short_name: "DonateWay",
    description: "Verified, transparent giving with Pi",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#68418c",
    lang: "ar",
    dir: "rtl",
    icons: [{ src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" }],
  };
}
