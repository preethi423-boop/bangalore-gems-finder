import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  compact?: boolean;
};

async function compressImageToDataUrl(file: File, maxWidth = 1280, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CoverImageUploadField({
  id = "rt-img",
  label = "Cover image (upload or URL)",
  value,
  onChange,
  compact = false,
}: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file (JPG, PNG, or WebP).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Image is too large (max 10 MB).");
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process image.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className={compact ? "text-xs" : undefined}>
        {label}
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={id}
          placeholder="https://... or upload an image"
          value={value.startsWith("data:") ? "" : value}
          onChange={(e) => {
            setError(null);
            onChange(e.target.value);
          }}
          className={compact ? "h-9 min-w-0 flex-1 text-xs" : "min-w-0 flex-1"}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFile(e)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading}
          className="h-9 shrink-0 gap-1.5 text-xs"
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <ImagePlus className="size-3.5 text-orange-600" />
          )}
          {uploading ? "Uploading..." : "Upload image"}
        </Button>
      </div>

      {error ? <p className="text-[11px] font-medium text-destructive">{error}</p> : null}

      {value ? (
        <div className="relative mt-1.5 overflow-hidden rounded-xl border border-border bg-muted/30">
          <img
            src={value}
            alt="Road trip cover preview"
            className="h-32 w-full object-cover"
          />
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="absolute right-2 top-2 h-7 gap-1 px-2 text-[11px] shadow-sm"
            onClick={() => onChange("")}
          >
            <Trash2 className="size-3" /> Remove
          </Button>
        </div>
      ) : null}
    </div>
  );
}
