"use client";

import * as React from "react";
import { PackagePlus, Save } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { createProduct, updateProduct } from "@/modules/products/product.service";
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
  const [isSaving, setIsSaving] = React.useState(false);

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
    } else {
      setName("");
      setSku("");
      setCategory("REFILLABLE_WATER");
      setUnitOfMeasure("JAR");
      setSalePrice("");
      setCostPrice("");
      setReorderLevel("20");
      setIsReusableJar(true);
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
        addToast({
          type: "success",
          title: "SKU Updated",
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
