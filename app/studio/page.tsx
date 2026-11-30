import Link from "next/link";
import { Clapperboard, Radar } from "lucide-react";
import { EmptyState, PageHeader, SetupNotice } from "@/components/page-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CoverImage } from "@/components/ui/cover-image";
import { PRODUCTION_STATUS_META } from "@/lib/constants";
import { listProductions } from "@/lib/queries";
import type { ProductionListItem } from "@/lib/types";
import { errorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

const dateFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export default async function StudioListPage() {
  let productions: ProductionListItem[];
  try {
    productions = await listProductions();
  } catch (e) {
    return (
      <>
        <PageHeader title="สตูดิโอแปลงบท & เจนคลิป" />
        <SetupNotice message={errorMessage(e)} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="สตูดิโอแปลงบท & เจนคลิป"
        description="จัดการบทคุณชายส้ม คัดลอกพรอมต์ไปเจนใน Google Flow แล้วอัปโหลด MP4 กลับมาเข้าคิวโพสต์"
      />
      {!productions.length ? (
        <EmptyState
          icon={<Clapperboard className="size-5" />}
          title="ยังไม่มีโปรเจกต์ในสตูดิโอ"
          description="เริ่มจากเลือกคลิปไวรัลในหน้าแดชบอร์ด แล้วกด “แปลงบทเป็นคุณชายส้ม”"
          action={
            <Button asChild variant="velvet">
              <Link href="/">
                <Radar /> ไปหน้าเรดาร์ไวรัล
              </Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {productions.map((p) => {
            const meta = PRODUCTION_STATUS_META[p.status];
            return (
              <li key={p.id}>
                <Link href={`/studio/${p.id}`} className="group block h-full rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                  <Card className="flex h-full gap-4 p-3 transition-shadow group-hover:shadow-md">
                    <div className="aspect-[9/16] w-24 shrink-0 overflow-hidden rounded-lg bg-muted">
                      <CoverImage
                        src={p.candidate?.thumbnail_url}
                        fallbackSrc={p.ingredient?.image_url}
                        placeholder="🐱"
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
                      <Badge variant={meta.variant} className="self-start">
                        {meta.label}
                      </Badge>
                      <p className="line-clamp-2 font-semibold group-hover:text-primary">{p.title_th}</p>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{p.fb_caption_th}</p>
                      <p className="mt-auto text-xs text-muted-foreground">
                        {p.candidate?.owner_username ? `จาก @${p.candidate.owner_username} · ` : ""}
                        {p.created_at ? dateFormatter.format(new Date(p.created_at)) : ""}
                      </p>
                    </div>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
