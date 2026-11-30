"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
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
    <div className="flex flex-col gap-4 rounded-md border p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <label className="flex flex-col gap-1 text-sm">
        ชื่ออุปกรณ์
        <input
          type="text"
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
          className="rounded-md border px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        ประเภท
        <select
          value={form.category}
          onChange={(e) => onChange({ ...form, category: e.target.value as AssetCategory })}
          className="rounded-md border px-3 py-2"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {ASSET_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!form.name.trim()}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="text-sm text-gray-500 underline">
            ยกเลิก
          </button>
        )}
      </div>
    </div>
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
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">จัดการอุปกรณ์</h1>
        <Link href="/admin" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">
        หน้านี้ใช้สำหรับเพิ่ม/แก้ไขข้อมูลอุปกรณ์ และแก้ไขสถานะกรณีข้อมูลผิดพลาดเท่านั้น
        การเบิก-คืนอุปกรณ์ตามปกติให้ใช้หน้าสแกน QR ที่ <Link href="/assets/scan" className="underline">/assets/scan</Link> แทน
      </p>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!showCreate && editingId === null && (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="self-start rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50"
        >
          + เพิ่มอุปกรณ์ใหม่
        </button>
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
        <p className="text-sm text-gray-500">กำลังโหลด...</p>
      ) : assets.length === 0 ? (
        <p className="text-sm text-gray-500">ยังไม่มีอุปกรณ์ในระบบ</p>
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
              <div key={asset.id} className="flex flex-col gap-2 rounded-md border p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium">{asset.name}</p>
                    <p className="text-xs text-gray-500">
                      {ASSET_CATEGORY_LABELS[asset.category]} · {ASSET_STATUS_LABELS[asset.status]}
                    </p>
                  </div>
                  <div className="flex gap-3 text-sm">
                    <button type="button" onClick={() => startEdit(asset)} className="underline">
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(asset.id)}
                      className="text-red-600 underline"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-gray-500">แก้ไขสถานะ:</span>
                  {MANUAL_ASSET_STATUSES.map((status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={asset.status === status}
                      onClick={() => handleStatusChange(asset.id, status)}
                      className="rounded-md border px-2 py-1 disabled:opacity-40"
                    >
                      {ASSET_STATUS_LABELS[status]}
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </main>
  );
}

export default function AdminAssetsPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AdminAssetsContent />
    </RequireAuth>
  );
}
