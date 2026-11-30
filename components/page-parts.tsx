import { AlertTriangle } from "lucide-react";
import { SetupSqlActions } from "@/components/setup-sql-actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

function resolveSupabaseSqlEditorUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const match = raw.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
  return match?.[1]
    ? `https://supabase.com/dashboard/project/${match[1]}/sql/new`
    : "https://supabase.com/dashboard";
}

export function SetupNotice({ message }: { message: string }) {
  const sqlEditorUrl = resolveSupabaseSqlEditorUrl();

  return (
    <Card className="border-primary/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-primary">
          <AlertTriangle className="size-5" aria-hidden="true" /> ขั้นตอนแรก: สร้างตารางฐานข้อมูลบน Supabase (ทำครั้งเดียว)
        </CardTitle>
        <CardDescription>
          ยังไม่มีตารางในโปรเจกต์ Supabase ของคุณ กดปุ่มด้านล่างเพื่อคัดลอกโค้ดจาก{" "}
          <code>supabase/migrations/001_init_khun_chai_som.sql</code> ไปวางรันใน SQL Editor ได้ทันที
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <SetupSqlActions sqlEditorUrl={sqlEditorUrl} />
        <details className="rounded-lg border bg-muted/40 p-3 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground">
            รายละเอียดข้อความจากระบบฐานข้อมูล
          </summary>
          <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 whitespace-pre-wrap">{message}</pre>
        </details>
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-10 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground">{icon}</div>
      <div>
        <p className="font-medium">{title}</p>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
