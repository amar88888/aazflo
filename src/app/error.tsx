"use client";

import { CrashScreen } from "@/components/crash-screen";

export default function Error({ error }: { error: Error & { digest?: string } }) {
  return <CrashScreen error={error} />;
}
