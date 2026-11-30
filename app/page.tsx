import { Clock, Film, Flame, ListChecks } from "lucide-react";
import { ViralRadar } from "@/components/dashboard/viral-radar";
import { PageHeader, SetupNotice } from "@/components/page-parts";
import { Card } from "@/components/ui/card";
import { loadDashboard } from "@/lib/queries";
import { formatThaiDateTime } from "@/lib/time";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

function StatCard({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <Card className="flex items-center gap-4 p-4">
      <div className="velvet-gradient grid size-11 shrink-0 place-items-center rounded-xl text-white shadow-md">{icon}</div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-xl font-bold">{value}</p>
        {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </Card>
  );
}

export default async function DashboardPage() {
  let data: Awaited<ReturnType<typeof loadDashboard>>;
  try {
    data = await loadDashboard();
  } catch (e) {
    return (
      <>
        <PageHeader title="แดชบอร์ด & เรดาร์ไวรัล" />
        <SetupNotice message={errorMessage(e)} />
      </>
    );
  }

  const { config, candidates, ingredients, stats } = data;

  return (
    <>
      <PageHeader
        title="แดชบอร์ด & เรดาร์ไวรัล"
        description="กวาดหา Reels ที่กำลังไวรัลในรอบ 7 วัน แล้วส่งให้ Gemini แปลงบทเป็นคุณชายส้ม 15 วินาที"
      />

      <section className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="สรุปสถิติ">
        <StatCard icon={<Flame className="size-5" />} label="คลิปไวรัลใหม่ (7 วัน)" value={`${stats.newViral7d} คลิป`} />
        <StatCard icon={<Film className="size-5" />} label="รอเจนวิดีโอ" value={`${stats.awaitingVideo} โปรเจกต์`} />
        <StatCard
          icon={<ListChecks className="size-5" />}
          label="คิวโพสต์วันนี้"
          value={`${stats.todayQueue} / ${stats.maxPerDay} สล็อต`}
          hint={stats.todayQueue >= stats.maxPerDay ? "คิววันนี้เต็มแล้ว คลิปถัดไปจะไปวันพรุ่งนี้" : undefined}
        />
        <StatCard
          icon={<Clock className="size-5" />}
          label="โพสต์รอบถัดไป"
          value={stats.nextPost ? formatThaiDateTime(stats.nextPost.scheduled_at_utc, config.timezone) : "ยังไม่มีคิว"}
        />
      </section>

      <ViralRadar sources={config.target_ig_sources} candidates={candidates} ingredients={ingredients} />
    </>
  );
}
