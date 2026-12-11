import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, SetupNotice } from "@/components/page-parts";
import { ProductionEditor } from "@/components/studio/production-editor";
import { Button } from "@/components/ui/button";
import { FLOW_WEB_URL } from "@/lib/constants";
import { UUID_RE } from "@/lib/http";
import { loadProduction } from "@/lib/queries";
import { errorMessage } from "@/lib/utils";
import { isWrapperEnabled } from "@/lib/video-generator";

export const dynamic = "force-dynamic";

export default async function StudioDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ autorun?: string }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!UUID_RE.test(id)) notFound();

  let data: Awaited<ReturnType<typeof loadProduction>>;
  try {
    data = await loadProduction(id);
  } catch (e) {
    return (
      <>
        <PageHeader title="สตูดิโอ" />
        <SetupNotice message={errorMessage(e)} />
      </>
    );
  }
  if (!data.production) notFound();

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ml-2">
        <Link href="/studio">
          <ArrowLeft /> กลับไปรายการโปรเจกต์
        </Link>
      </Button>
      <ProductionEditor
        key={data.production.id}
        production={data.production}
        ingredients={data.ingredients}
        slot={data.slot}
        timezone={data.timezone}
        flowWorkerUrl={data.flowWorkerUrl}
        wrapperEnabled={isWrapperEnabled()}
        flowUrl={FLOW_WEB_URL}
        autoRun={query.autorun === "1"}
      />
    </>
  );
}
