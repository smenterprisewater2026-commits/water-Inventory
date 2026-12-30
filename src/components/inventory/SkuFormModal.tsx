"use client";

import * as React from "react";
import { PackagePlus, Save } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { createProduct, updateProduct } from "@/modules/products/product.service";
import { adjustStock } from "@/modules/inventory/inventory.service";
import { adjustEmptyJarStock } from "@/modules/jars/jar.service";
import { InventoryItemRecord } from "@/modules/inventory/inventory.schema";
import { z } from "zod";
import { ProductCategoryEnum } from "@/modules/products/product.schema";

type ProductCategory = z.infer<typeof ProductCategoryEnum>;

interface SkuFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: InventoryItemRecord | null;
  onSaved: () => void;
}

const CATEGORIES: Array<{ value: ProductCategory; label: string }> = [
  { value: "REFILLABLE_WATER", label: "Refillable Water Jar (20L/10L)" },
  { value: "PACKAGED_WATER", label: "Packaged Water Bottle / Case" },
  { value: "EMPTY_JAR_ASSET", label: "Empty Jar Asset" },
  { value: "BEVERAGE", label: "Beverage / Cold Drink" },
  { value: "DISPENSER_EQUIPMENT", label: "Dispenser / Equipment" },
  { value: "CONSUMABLE", label: "Consumable / Accessory" },
  { value: "SERVICE", label: "Service" },
];

export function SkuFormModal({
  isOpen,
  onClose,
  editingItem,
  onSaved,
}: SkuFormModalProps) {
  const { addToast } = useToast();
  const isEdit = Boolean(editingItem);

  const [name, setName] = React.useState("");
  const [sku, setSku] = React.useState("");
  const [category, setCategory] = React.useState<ProductCategory>("REFILLABLE_WATER");
  const [unitOfMeasure, setUnitOfMeasure] = React.useState("UNIT");
  const [salePrice, setSalePrice] = React.useState("");
  const [costPrice, setCostPrice] = React.useState("");
  const [reorderLevel, setReorderLevel] = React.useState("20");
  const [isReusableJar, setIsReusableJar] = React.useState(false);
  const [filledStockInput, setFilledStockInput] = React.useState("0");
  const [emptyStockInput, setEmptyStockInput] = React.useState("0");
  const [isSaving, setIsSaving] = React.useState(false);

  const isLocalTrackedJar = Boolean(
    isEdit &&
      editingItem &&
      (isReusableJar || editingItem.is_reusable_jar) &&
      category !== "EMPTY_JAR_ASSET" &&
      !name.toLowerCase().includes("bisleri")
  );

  React.useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setName(editingItem.name);
      setSku(editingItem.sku);
      setCategory((editingItem.category as ProductCategory) || "PACKAGED_WATER");
      setUnitOfMeasure(editingItem.unit_of_measure || "UNIT");
      setSalePrice("");
      setCostPrice(editingItem.cost_price > 0 ? String(editingItem.cost_price) : "");
      setReorderLevel(String(editingItem.reorder_level ?? 20));
      setIsReusableJar(Boolean(editingItem.is_reusable_jar));
      setFilledStockInput(String(editingItem.current_stock ?? editingItem.available_stock ?? 0));
      setEmptyStockInput(String(editingItem.empty_quantity ?? 0));
    } else {
      setName("");
      setSku("");
      setCategory("REFILLABLE_WATER");
      setUnitOfMeasure("JAR");
      setSalePrice("");
      setCostPrice("");
      setReorderLevel("20");
      setIsReusableJar(true);
      setFilledStockInput("0");
      setEmptyStockInput("0");
    }
  }, [isOpen, editingItem]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedSku =
      sku.trim() ||
      trimmedName
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 20) ||
      `SKU-${Date.now().toString().slice(-5)}`;

    if (trimmedName.length < 2) {
      addToast({
        type: "error",
        title: "Name Required",
        message: "Please enter a product name (at least 2 characters).",
      });
      return;
    }

    const parsedCost = costPrice.trim() ? Number(costPrice) : 0;
    const parsedSale = salePrice.trim() ? Number(salePrice) : 0;
    const parsedReorder = Math.max(0, parseInt(reorderLevel || "0", 10) || 0);

    if (Number.isNaN(parsedCost) || parsedCost < 0 || Number.isNaN(parsedSale) || parsedSale < 0) {
      addToast({
        type: "error",
        title: "Invalid Price",
        message: "Prices must be valid non-negative numbers.",
      });
      return;
    }

    setIsSaving(true);
    try {
      if (isEdit && editingItem) {
        const updatePayload: Record<string, unknown> = {
          sku: trimmedSku,
          name: trimmedName,
          category,
          unit_of_measure: unitOfMeasure.trim() || "UNIT",
          cost_price: parsedCost,
          reorder_level: parsedReorder,
          is_reusable_jar: isReusableJar,
        };
        if (salePrice.trim() !== "") {
          updatePayload.default_sale_price = parsedSale;
        }
        const res = await updateProduct(editingItem.product_id, updatePayload);
        if (!res.success) {
          addToast({
            type: "error",
            title: "Update Failed",
            message: res.error || "Could not update catalog SKU.",
          });
          return;
        }

        // Update Filled Stock if changed
        const oldFilled = Number(editingItem.current_stock ?? editingItem.available_stock ?? 0);
        const newFilled = Math.max(0, parseInt(filledStockInput || "0", 10) || 0);
        if (newFilled !== oldFilled) {
          const adjRes = await adjustStock({
            product_id: editingItem.product_id,
            quantity_delta: newFilled - oldFilled,
            reason: `Updated from Edit SKU (${oldFilled} → ${newFilled})`,
          });
          if (!adjRes.success) {
            addToast({
              type: "error",
              title: "Filled Stock Update Failed",
              message: adjRes.error || "Could not update filled stock.",
            });
            return;
          }
        }

        // Update Empty Jar Stock if changed (for 20L local jar)
        if (isLocalTrackedJar) {
          const oldEmpty = Number(editingItem.empty_quantity ?? 0);
          const newEmpty = Math.max(0, parseInt(emptyStockInput || "0", 10) || 0);
          if (newEmpty !== oldEmpty) {
            const empRes = await adjustEmptyJarStock({
              productId: editingItem.product_id,
              mode: "SET",
              quantity: newEmpty,
            });
            if (!empRes.success) {
              addToast({
                type: "error",
                title: "Empty Stock Update Failed",
                message: empRes.error || "Could not update empty jar stock.",
              });
              return;
            }
          }
        }

        addToast({
          type: "success",
          title: "SKU & Stock Updated",
          message: `Updated "${trimmedName}" successfully.`,
        });
      } else {
        const res = await createProduct({
          sku: trimmedSku,
          name: trimmedName,
          category,
          unit_of_measure: unitOfMeasure.trim() || "UNIT",
          default_sale_price: parsedSale,
          deposit_amount: 0,
          cost_price: parsedCost,
          hsn_code: "2201",
          gst_rate: 0,
          cgst_rate: 0,
          sgst_rate: 0,
          igst_rate: 0,
          cess_rate: 0,
          reorder_level: parsedReorder,
          is_reusable_jar: isReusableJar,
          is_active: true,
        });
        if (!res.success) {
          addToast({
            type: "error",
            title: "Create Failed",
            message: res.error || "Could not create catalog SKU.",
          });
          return;
        }
        addToast({
          type: "success",
          title: "Catalog SKU Created",
          message: `Added "${trimmedName}" (${trimmedSku}) to your catalog.`,
        });
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Error",
        message: err instanceof Error ? err.message : "Failed to save catalog SKU.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onClose={() => !isSaving && onClose()} className="max-w-lg">
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 border-b border-border pb-3">
          <div className="h-9 w-9 rounded-xl bg-sky-500/15 text-sky-600 flex items-center justify-center">
            <PackagePlus className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-foreground">
              {isEdit ? "Edit Catalog SKU" : "Create New Catalog SKU"}
            </h3>
            <p className="text-xs text-muted-foreground">
              {isEdit
                ? "Update product details, buying cost, or low-stock alert level."
                : "Add a new water jar, bottle, drink, or accessory to your catalog."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-bold text-foreground">Product Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 20L Normal Water Jar"
              className="text-xs"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">SKU Code (Auto if blank)</label>
            <Input
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="e.g. JAR-20L-NORM"
              className="text-xs font-mono uppercase"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">Unit of Measure</label>
            <Input
              value={unitOfMeasure}
              onChange={(e) => setUnitOfMeasure(e.target.value)}
              placeholder="JAR / CASE / BOTTLE / UNIT"
              className="text-xs uppercase"
            />
          </div>

          <div className="space-y-1 sm:col-span-2">
            <label className="text-xs font-bold text-foreground">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ProductCategory)}
              className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs text-foreground"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">
              Selling Price (₹){isEdit ? " (leave blank to keep)" : ""}
            </label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={salePrice}
              onChange={(e) => setSalePrice(e.target.value)}
              placeholder={isEdit ? "Keep current" : "e.g. 50"}
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">Buying / Cost Price (₹)</label>
            <Input
              type="number"
              min="0"
              step="0.01"
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              placeholder="e.g. 10"
              className="text-xs"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-foreground">Low Stock Alert Level</label>
            <Input
              type="number"
              min="0"
              step="1"
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
              placeholder="20"
              className="text-xs"
            />
          </div>

          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={isReusableJar}
                onChange={(e) => setIsReusableJar(e.target.checked)}
                className="h-4 w-4 rounded text-sky-600 focus:ring-sky-500"
              />
              Reusable returnable jar
            </label>
          </div>

          {/* Direct Stock Fields when Editing */}
          {isEdit && editingItem && (
            <div className="sm:col-span-2 rounded-2xl border-2 border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-3 space-y-2.5">
              <div className="text-[11px] font-black uppercase tracking-wider text-sky-800 dark:text-sky-200">
                Stock Counts (স্টক সংখ্যা পরিবর্তন)
              </div>
              <div className={`grid gap-2.5 ${isLocalTrackedJar ? "grid-cols-3" : "grid-cols-1"}`}>
                <div className="space-y-1">
                  <label className="text-[10px] font-black uppercase text-sky-700 dark:text-sky-300 block">
                    {isLocalTrackedJar ? "Filled (ভর্তি)" : "In Stock"}
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step="1"
                    value={filledStockInput}
                    onChange={(e) => setFilledStockInput(e.target.value)}
                    className="h-10 text-center text-sm font-black bg-white dark:bg-[#111827]"
                  />
                </div>

                {isLocalTrackedJar && (
                  <>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300 block">
                        Empty (খালি)
                      </label>
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        value={emptyStockInput}
                        onChange={(e) => setEmptyStockInput(e.target.value)}
                        className="h-10 text-center text-sm font-black bg-white dark:bg-[#111827]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                        Customers
                      </label>
                      <div className="h-10 rounded-md border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                        {editingItem.customer_holding_jars ?? 0}
                      </div>
                    </div>
                  </>
                )}
              </div>
              {isLocalTrackedJar && (
                <p className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  Tip: To add/edit individual customer jars, go to <strong>Bottle Tracking (Jars)</strong> → <strong>Add Prev. Jars</strong>.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={isSaving}
            className="gap-1.5 bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-bold"
          >
            <Save className="h-3.5 w-3.5" />
            {isSaving ? "Saving..." : isEdit ? "Save Changes" : "Create SKU"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
