import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <span className="text-6xl" aria-hidden>
        🙀
      </span>
      <h1 className="text-2xl font-bold">ไม่พบหน้าที่ต้องการขอรับ</h1>
      <p className="text-muted-foreground">คุณชายส้มหาทั่วบ้านแล้ว แต่ไม่เจอหน้านี้</p>
      <Button asChild variant="velvet">
        <Link href="/">กลับหน้าแดชบอร์ด</Link>
      </Button>
    </div>
  );
}
