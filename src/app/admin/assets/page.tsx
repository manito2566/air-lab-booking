"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AdminNav } from "@/components/admin/AdminNav";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select } from "@/components/ui/Input";
import {
  ASSET_CATEGORY_LABELS,
  ASSET_STATUS_LABELS,
  MANUAL_ASSET_STATUSES,
  createAsset,
  deleteAsset,
  listAssets,
  setAssetStatus,
  updateAsset,
  type AssetInput,
} from "@/lib/admin/assets";
import type { Asset, AssetCategory, AssetStatus } from "@/lib/types";

const CATEGORIES: AssetCategory[] = ["lego", "robot_other", "accessory", "other"];

const STATUS_TONE: Record<AssetStatus, "success" | "primary" | "warning" | "danger" | "neutral"> = {
  available: "success",
  in_use: "primary",
  under_repair: "warning",
  lost: "danger",
};

function emptyForm(): AssetInput {
  return { name: "", category: "lego" };
}

function AssetFormCard({
  title,
  form,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  title: string;
  form: AssetInput;
  onChange: (next: AssetInput) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
}) {
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <Label>
        ชื่ออุปกรณ์
        <Input
          type="text"
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
        />
      </Label>
      <Label>
        ประเภท
        <Select
          value={form.category}
          onChange={(e) => onChange({ ...form, category: e.target.value as AssetCategory })}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {ASSET_CATEGORY_LABELS[c]}
            </option>
          ))}
        </Select>
      </Label>
      <div className="flex gap-2">
        <Button type="button" onClick={onSubmit} disabled={!form.name.trim()}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
      </div>
    </Card>
  );
}

function AdminAssetsContent() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<AssetInput>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<AssetInput>(emptyForm());

  async function refresh() {
    setLoading(true);
    try {
      setAssets(await listAssets());
      setError(null);
    } catch {
      setError("โหลดข้อมูลอุปกรณ์ไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      refresh();
    });
  }, []);

  async function handleCreate() {
    try {
      await createAsset(createForm);
      setShowCreate(false);
      setCreateForm(emptyForm());
      await refresh();
    } catch {
      setError("สร้างอุปกรณ์ไม่สำเร็จ");
    }
  }

  function startEdit(asset: Asset) {
    setEditingId(asset.id);
    setEditForm({ name: asset.name, category: asset.category });
  }

  async function handleUpdate() {
    if (!editingId) return;
    try {
      await updateAsset(editingId, editForm);
      setEditingId(null);
      await refresh();
    } catch {
      setError("บันทึกการแก้ไขไม่สำเร็จ");
    }
  }

  async function handleDelete(assetId: string) {
    if (!confirm("ยืนยันการลบอุปกรณ์นี้?")) return;
    try {
      await deleteAsset(assetId);
      await refresh();
    } catch {
      setError("ลบอุปกรณ์ไม่สำเร็จ");
    }
  }

  async function handleStatusChange(assetId: string, status: AssetStatus) {
    try {
      await setAssetStatus(assetId, status);
      await refresh();
    } catch {
      setError("เปลี่ยนสถานะไม่สำเร็จ");
    }
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-foreground">จัดการอุปกรณ์</h1>
          <Link href="/admin" className="text-sm text-muted underline hover:text-foreground">
            กลับ
          </Link>
        </div>
        <AdminNav />

        <div className="rounded-xl bg-warning/10 p-3 text-xs text-warning">
          หน้านี้ใช้สำหรับเพิ่ม/แก้ไขข้อมูลอุปกรณ์ และแก้ไขสถานะกรณีข้อมูลผิดพลาดเท่านั้น
          การเบิก-คืนอุปกรณ์ตามปกติให้ใช้หน้าสแกน QR ที่{" "}
          <Link href="/assets/scan" className="underline">
            /assets/scan
          </Link>{" "}
          แทน
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        {!showCreate && editingId === null && (
          <Button type="button" variant="secondary" className="self-start" onClick={() => setShowCreate(true)}>
            + เพิ่มอุปกรณ์ใหม่
          </Button>
        )}

        {showCreate && (
          <AssetFormCard
            title="เพิ่มอุปกรณ์ใหม่"
            form={createForm}
            onChange={setCreateForm}
            onSubmit={handleCreate}
            onCancel={() => {
              setShowCreate(false);
              setCreateForm(emptyForm());
            }}
            submitLabel="สร้างอุปกรณ์"
          />
        )}

        {loading ? (
          <p className="py-8 text-center text-sm text-muted">กำลังโหลด...</p>
        ) : assets.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">ยังไม่มีอุปกรณ์ในระบบ</p>
        ) : (
          <div className="flex flex-col gap-3">
            {assets.map((asset) =>
              editingId === asset.id ? (
                <AssetFormCard
                  key={asset.id}
                  title={`แก้ไข: ${asset.name}`}
                  form={editForm}
                  onChange={setEditForm}
                  onSubmit={handleUpdate}
                  onCancel={() => setEditingId(null)}
                  submitLabel="บันทึก"
                />
              ) : (
                <Card key={asset.id} className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium text-foreground">{asset.name}</p>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted">{ASSET_CATEGORY_LABELS[asset.category]}</span>
                        <Badge tone={STATUS_TONE[asset.status]}>{ASSET_STATUS_LABELS[asset.status]}</Badge>
                      </div>
                    </div>
                    <div className="flex gap-3 text-sm">
                      <button
                        type="button"
                        onClick={() => startEdit(asset)}
                        className="text-muted underline hover:text-foreground"
                      >
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(asset.id)}
                        className="text-danger underline hover:opacity-80"
                      >
                        ลบ
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted">แก้ไขสถานะ:</span>
                    {MANUAL_ASSET_STATUSES.map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={asset.status === status}
                        onClick={() => handleStatusChange(asset.id, status)}
                        className="rounded-xl border border-border px-2 py-1 text-foreground transition-colors hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {ASSET_STATUS_LABELS[status]}
                      </button>
                    ))}
                  </div>
                </Card>
              )
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AdminAssetsPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AdminAssetsContent />
    </RequireAuth>
  );
}
