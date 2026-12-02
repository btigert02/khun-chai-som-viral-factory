"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, ExternalLink, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { apiFetch, copyToClipboard } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            ux_mode?: "popup" | "redirect";
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with";
              shape?: "rectangular" | "pill";
              width?: number;
              logo_alignment?: "left" | "center";
            },
          ) => void;
          prompt: () => void;
        };
      };
    };
  }
}

export function GoogleLoginCard({
  initialClientId,
  ownerEmail,
  nextPath,
}: {
  initialClientId: string | null;
  ownerEmail: string;
  nextPath: string;
}) {
  const router = useRouter();
  const btnContainerRef = useRef<HTMLDivElement>(null);

  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [setupInput, setSetupInput] = useState(initialClientId ?? "");
  const [activeClientId, setActiveClientId] = useState(initialClientId ?? "");
  const [verifying, setVerifying] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedOrigin, setCopiedOrigin] = useState<string | null>(null);
  const [currentOrigin, setCurrentOrigin] = useState("https://khun-chai-som-viral-factory.vercel.app");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setCurrentOrigin(window.location.origin);
      if (window.google?.accounts?.id) {
        setScriptLoaded(true);
      }
    }
  }, []);

  const handleCredential = useCallback(
    async (credential: string, clientIdUsed: string) => {
      setVerifying(true);
      setErrorText(null);
      const id = toast.loading("กำลังตรวจสอบบัญชี Google และเข้าสู่ระบบ...");
      try {
        const res = await apiFetch<{ user: { full_name: string | null; email: string } }>("/api/auth/google", {
          method: "POST",
          body: JSON.stringify({
            credential,
            setupClientId: initialClientId ? undefined : clientIdUsed,
          }),
        });
        toast.success(`ยินดีต้อนรับ ${res.user.full_name || res.user.email}!`, { id });
        const safeNext = nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";
        router.replace(safeNext);
        router.refresh();
      } catch (e) {
        const msg = errorMessage(e);
        setErrorText(msg);
        toast.error(msg, { id });
        setVerifying(false);
      }
    },
    [initialClientId, nextPath, router],
  );

  useEffect(() => {
    const cid = activeClientId.trim();
    if (!scriptLoaded || !cid || !cid.endsWith(".apps.googleusercontent.com")) return;
    if (!window.google?.accounts?.id || !btnContainerRef.current) return;

    btnContainerRef.current.replaceChildren();
    window.google.accounts.id.initialize({
      client_id: cid,
      ux_mode: "popup",
      callback: (resp) => {
        if (resp.credential) {
          void handleCredential(resp.credential, cid);
        }
      },
    });
    window.google.accounts.id.renderButton(btnContainerRef.current, {
      theme: "filled_black",
      size: "large",
      shape: "pill",
      text: "continue_with",
      width: 320,
      logo_alignment: "left",
    });
  }, [activeClientId, handleCredential, scriptLoaded]);

  async function copyOrigin(origin: string) {
    try {
      await copyToClipboard(origin);
      setCopiedOrigin(origin);
      toast.success(`คัดลอก ${origin} แล้ว`);
      window.setTimeout(() => setCopiedOrigin(null), 2000);
    } catch {
      toast.error("คัดลอกไม่สำเร็จ");
    }
  }

  function applySetupClientId(e: React.FormEvent) {
    e.preventDefault();
    const clean = setupInput.trim();
    if (!clean.endsWith(".apps.googleusercontent.com")) {
      setErrorText("Google Client ID ต้องลงท้ายด้วย .apps.googleusercontent.com");
      return;
    }
    setErrorText(null);
    setActiveClientId(clean);
    toast.success("โหลดปุ่ม Sign in with Google แล้ว! กดเข้าสู่ระบบด้านล่างเพื่อบันทึกถาวรได้เลย");
  }

  const originsToRegister = Array.from(
    new Set([
      "https://khun-chai-som-viral-factory.vercel.app",
      "http://localhost:3000",
      currentOrigin,
    ]),
  );

  return (
    <>
      <Script
        src="https://accounts.google.com/gsi/client"
        strategy="afterInteractive"
        onLoad={() => setScriptLoaded(true)}
      />

      <div className="mx-auto grid w-full max-w-md gap-6 py-8">
        <Card className="border-primary/40 shadow-xl">
          <CardHeader className="items-center text-center">
            <div className="velvet-gradient mb-2 grid size-16 place-items-center rounded-2xl text-3xl shadow-lg" aria-hidden="true">
              🐱
            </div>
            <CardTitle className="text-2xl font-bold">Khun Chai Som Viral Factory</CardTitle>
            <CardDescription>
              กรุณาเชื่อมต่อบัญชี Google ของคุณเพื่อเข้าใช้งานโรงงานผลิตคลิปไวรัลคุณชายส้ม
            </CardDescription>
          </CardHeader>

          <CardContent className="grid gap-5">
            {activeClientId ? (
              <div className="grid place-items-center gap-3 py-2">
                {verifying ? (
                  <div className="flex items-center gap-2 rounded-full border bg-muted px-6 py-3 text-sm font-medium">
                    <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                    กำลังเข้าสู่ระบบด้วยบัญชี Google...
                  </div>
                ) : (
                  <div ref={btnContainerRef} className="min-h-11" />
                )}

                <p className="flex items-center gap-1.5 text-center text-xs text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-success" aria-hidden="true" />
                  ยืนยันตัวตนปลอดภัยผ่าน Google Identity Services โดยตรง
                </p>
              </div>
            ) : null}

            {errorText ? (
              <div
                role="alert"
                className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-center text-xs font-medium text-destructive"
              >
                {errorText}
              </div>
            ) : null}

            {/* แสดงกล่องตั้งค่าครั้งแรกเฉพาะกรณีที่ยังไม่ได้ผูก Google Client ID */}
            {!initialClientId ? (
              <form onSubmit={applySetupClientId} className="grid gap-3 rounded-xl border bg-muted/40 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-foreground">
                    <KeyRound className="size-4 text-primary" aria-hidden="true" />
                    ตั้งค่า Google Client ID ครั้งแรก (ทำครั้งเดียว)
                  </span>
                  <Badge variant="velvet">สำหรับแอดมิน</Badge>
                </div>

                <ol className="grid list-decimal gap-1.5 pl-4 text-muted-foreground leading-relaxed">
                  <li>
                    เปิด{" "}
                    <a
                      href="https://console.cloud.google.com/apis/credentials"
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-primary underline underline-offset-2"
                    >
                      Google Cloud Credentials <ExternalLink className="inline size-3" aria-hidden="true" />
                    </a>{" "}
                    แล้วกด <strong>Create Credentials → OAuth client ID</strong> (เลือกชนิด <strong>Web application</strong>)
                  </li>
                  <li>
                    ในหัวข้อ <strong>Authorized JavaScript origins</strong> กดเพิ่ม URL ทั้งสองรายการนี้:
                    <div className="mt-1.5 grid gap-1">
                      {originsToRegister.map((orig) => (
                        <div key={orig} className="flex items-center justify-between gap-1 rounded border bg-background px-2 py-1 font-mono text-[11px]">
                          <span className="truncate">{orig}</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                            onClick={() => void copyOrigin(orig)}
                          >
                            {copiedOrigin === orig ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </li>
                  <li>
                    คัดลอกค่า <strong>Client ID</strong> มาวางด้านล่าง แล้วล็อกอินด้วยบัญชี{" "}
                    <code className="font-mono text-foreground">{ownerEmail}</code> ระบบจะจำค่าไว้ให้ทุกเครื่องทันทีโดยไม่ต้อง Deploy ใหม่!
                  </li>
                </ol>

                <div className="grid gap-1.5 pt-1">
                  <Label htmlFor="google-client-id" className="text-xs">
                    Google OAuth Client ID
                  </Label>
                  <Input
                    id="google-client-id"
                    value={setupInput}
                    onChange={(e) => setSetupInput(e.target.value)}
                    placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                    className="font-mono text-xs"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>

                <Button type="submit" variant="velvet" size="sm">
                  แสดงปุ่มเข้าสู่ระบบด้วย Google
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
