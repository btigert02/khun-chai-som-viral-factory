import { PageHeader, SetupNotice } from "@/components/page-parts";
import { FacebookConnectionCard } from "@/components/schedule/facebook-connection-card";
import { SlotSettings } from "@/components/schedule/slot-settings";
import { WeekCalendar } from "@/components/schedule/week-calendar";
import { loadSchedule } from "@/lib/queries";
import { normalizeSlots } from "@/lib/time";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  let data: Awaited<ReturnType<typeof loadSchedule>>;
  try {
    data = await loadSchedule(7);
  } catch (e) {
    return (
      <>
        <PageHeader title="ปฏิทินคิวโพสต์" />
        <div className="grid gap-6">
          <FacebookConnectionCard />
          <SetupNotice message={errorMessage(e)} />
        </div>
      </>
    );
  }

  const { config, dates, slots, ready, history } = data;
  const activeSlots = normalizeSlots(config.active_slots);

  return (
    <>
      <PageHeader
        title="ปฏิทินคิวโพสต์ & ตั้งค่าเวลา"
        description={`โพสต์ Facebook Reels อัตโนมัติไม่เกินวันละ 3 คลิป · โซนเวลา ${config.timezone}`}
      />
      <div className="grid gap-6">
        <FacebookConnectionCard timezone={config.timezone} />
        <SlotSettings initialSlots={activeSlots} initialMaxPerDay={config.max_per_day} />
        <WeekCalendar
          dates={dates}
          slots={slots}
          history={history}
          activeSlots={activeSlots}
          maxPerDay={Math.min(config.max_per_day, activeSlots.length)}
          timezone={config.timezone}
          ready={ready}
        />
      </div>
    </>
  );
}
