import { useState } from "react";
import { Check, Copy, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface PixKeyDisplayProps {
  pixKey?: string | null | undefined;
  label?: string;
  compact?: boolean;
  className?: string;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback abaixo caso o contexto não permita navigator.clipboard
    }
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function PixKeyDisplay({
  pixKey,
  label = "Chave PIX",
  compact = false,
  className,
}: PixKeyDisplayProps) {
  const [copied, setCopied] = useState(false);
  const trimmed = pixKey?.trim();

  if (!trimmed) return null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyTextToClipboard(trimmed);
    if (ok) {
      setCopied(true);
      toast.success("Chave PIX copiada!");
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error("Não foi possível copiar a chave PIX.");
    }
  };

  if (compact) {
    return (
      <div
        className={cn(
          "mt-1 flex items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/5 px-1.5 py-0.5 text-[10px] font-normal text-foreground max-w-full",
          className,
        )}
      >
        <QrCode className="size-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span className="font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">PIX:</span>
        <span className="truncate font-mono text-[10px]" title={trimmed}>
          {trimmed}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          title={copied ? "Chave PIX copiada!" : "Copiar chave PIX"}
          className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300 transition-colors"
        >
          {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
          <span>{copied ? "Copiado" : "Copiar"}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
          <QrCode className="size-3.5 shrink-0" />
          {label}
        </span>
        <p className="mt-0.5 truncate font-mono text-xs font-medium text-foreground" title={trimmed}>
          {trimmed}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handleCopy}
        className="h-7 shrink-0 gap-1.5 border-emerald-500/30 bg-background/80 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
      >
        {copied ? (
          <>
            <Check className="size-3.5" />
            Copiado
          </>
        ) : (
          <>
            <Copy className="size-3.5" />
            Copiar
          </>
        )}
      </Button>
    </div>
  );
}
