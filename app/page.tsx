"use client";

import dynamic from "next/dynamic";

const TeardownApp = dynamic(() => import("@/components/TeardownApp"), { ssr: false });

export default function Page() {
  return <TeardownApp />;
}
