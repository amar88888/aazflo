"use client";

import { useState } from "react";
import { updateProductInlineAction, deleteProductAction } from "./actions";
import { formatRM } from "@/lib/format";
import { Pencil, Trash2, X } from "lucide-react";

export type ProductRow = {
  id: string;
  name: string;
  sku: string;
  cogsPerUnit: number;
  priceTiktok: number | null;
  priceShopee: number | null;
  priceWoo: number | null;
  tiktokSku: string | null;
  shopeeSku: string | null;
  wooSku: string | null;
};

export function ProductsTable({ products }: { products: ProductRow[] }) {
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <table className="cards-sm w-full text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
          <th className="px-5 py-2.5">Produk</th>
          <th className="px-2.5 py-2.5">SKU</th>
          <th className="whitespace-nowrap px-2.5 py-2.5 text-right">TikTok</th>
          <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Shopee</th>
          <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Website</th>
          <th className="whitespace-nowrap px-2.5 py-2.5 text-right">COGS/unit</th>
          <th className="px-5 py-2.5"></th>
        </tr>
      </thead>
      <tbody>
        {products.map((p) =>
          editingId === p.id ? (
            <tr key={p.id} className="border-b border-slate-100 bg-white/5">
              <td colSpan={7} className="px-5 py-3">
                <form
                  action={async (fd) => {
                    await updateProductInlineAction(fd);
                    setEditingId(null);
                  }}
                  className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap"
                >
                  <input type="hidden" name="id" value={p.id} />
                  <div className="col-span-2 min-w-40 flex-1">
                    <p className="text-sm font-medium text-slate-800">{p.name}</p>
                    <p className="font-mono text-xs text-slate-500">{p.sku}</p>
                  </div>
                  {(
                    [
                      ["priceTiktok", "TikTok (RM)", p.priceTiktok],
                      ["priceShopee", "Shopee (RM)", p.priceShopee],
                      ["priceWoo", "Website (RM)", p.priceWoo],
                      ["cogsPerUnit", "COGS (RM)", p.cogsPerUnit],
                    ] as const
                  ).map(([name, label, val]) => (
                    <div key={name}>
                      <label className="mb-1 block text-xs text-slate-500">{label}</label>
                      <input
                        name={name}
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={val ?? ""}
                        placeholder="—"
                        className="w-full rounded-lg sm:w-24 border border-slate-300 px-2 py-1.5 text-sm"
                      />
                    </div>
                  ))}
                  <div className="col-span-2 flex gap-2">
                    <button type="submit" className="btn-primary h-10 flex-1 rounded-lg px-4 text-sm font-medium">
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Tutup"
                      className="h-10 rounded-lg border border-slate-300 px-4 text-sm text-slate-600 hover:bg-white/10"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </form>
              </td>
            </tr>
          ) : (
            <tr key={p.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
              <td className="c-full px-5 py-3 font-medium text-slate-800">
                {p.name}
                <span className="mt-0.5 block font-mono text-xs font-normal text-slate-500 sm:hidden">{p.sku}</span>
              </td>
              <td className="c-hide px-2.5 py-3">
                <p className="font-mono text-xs text-slate-600">{p.sku}</p>
              </td>
              <td data-label="TikTok" className="whitespace-nowrap px-2.5 py-3 text-right">
                {p.priceTiktok != null ? formatRM(p.priceTiktok) : <span className="text-slate-300">—</span>}
              </td>
              <td data-label="Shopee" className="whitespace-nowrap px-2.5 py-3 text-right">
                {p.priceShopee != null ? formatRM(p.priceShopee) : <span className="text-slate-300">—</span>}
              </td>
              <td data-label="Website" className="whitespace-nowrap px-2.5 py-3 text-right">
                {p.priceWoo != null ? formatRM(p.priceWoo) : <span className="text-slate-300">—</span>}
              </td>
              <td data-label="COGS/unit" className="whitespace-nowrap px-2.5 py-3 text-right font-medium">
                {p.cogsPerUnit > 0 ? formatRM(p.cogsPerUnit) : <span className="text-xs text-amber-600">belum isi</span>}
              </td>
              <td className="c-end px-2.5 py-3">
                <div className="flex items-center justify-end gap-2">
                  <button
                    onClick={() => setEditingId(p.id)}
                    className="flex h-9 items-center gap-1 rounded-md border border-slate-300 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100"
                    title="Edit harga & COGS"
                  >
                    <Pencil size={12} /> Edit
                  </button>
                  <form
                    action={deleteProductAction.bind(null, p.id)}
                    onSubmit={(e) => {
                      if (!confirm(`Padam ${p.name}?`)) e.preventDefault();
                    }}
                  >
                    <button className="flex h-9 w-9 items-center justify-center text-slate-400 hover:text-red-600" title="Padam" aria-label={`Padam ${p.name}`}>
                      <Trash2 size={15} />
                    </button>
                  </form>
                </div>
              </td>
            </tr>
          )
        )}
        {products.length === 0 && (
          <tr>
            <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
              Belum ada produk — tambah guna borang di sebelah
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
