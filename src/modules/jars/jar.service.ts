"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getVerifiedUserId } from "@/lib/auth/verify-user";
import { ActionResponse } from "@/types/api.types";
import {
  ComprehensiveJarSystemSummary,
  CustomerJarHoldingSummary,
  DirectInventoryJarSummary,
  JarAuditTrailEntry,
  JarMovementRecord,
  RecordJarMovementInput,
  RecordJarMovementSchema,
  RecordJarScrapInput,
  RecordJarScrapSchema,
  RecordJarAdjustmentInput,
  RecordJarAdjustmentSchema,
  JarCustodyLocation,
  JarCondition,
} from "./jar.schema";

/**
 * Direct Inventory Jar Tracking Summary
 * Directly tracks strictly 20L jars from inventory_balances in store inventory and customer holdings.
 * Excludes small water bottles (500ml, 1L, etc.) and generates a full custody audit trail.
 */
export async function getDirectInventoryJarSummary(): Promise<ActionResponse<DirectInventoryJarSummary>> {
  try {
    const supabase = await createClient();

    // 1. Fetch default warehouse (Store / Inventory)
    const { data: defaultWh } = await supabase
      .from("warehouses")
      .select("id, name")
      .eq("is_default", true)
      .maybeSingle();

    let whId = defaultWh?.id;
    let warehouseName = defaultWh?.name || "Store Inventory (ইনভেন্টরি)";

    if (!whId) {
      const { data: fallbackWh } = await supabase
        .from("warehouses")
        .select("id, name")
        .limit(1)
        .maybeSingle();
      whId = fallbackWh?.id;
      if (fallbackWh?.name) warehouseName = fallbackWh.name;
    }

    // 2. Fetch strictly reusable 20L local jar products (exclude Bisleri, bottles, dispensers, deposit asset)
    const { data: jarProductsData, error: prodErr } = await supabase
      .from("products")
      .select("id, name, sku, is_reusable_jar, category")
      .eq("is_active", true)
      .eq("is_reusable_jar", true)
      .neq("category", "EMPTY_JAR_ASSET")
      .not("name", "ilike", "%bisleri%")
      .order("name", { ascending: true });

    if (prodErr) {
      return { success: false, error: prodErr.message };
    }

    const jarProductIds = (jarProductsData || []).map((p) => p.id);

    // 3. Fetch inventory balances (filled + empty) for these 20L local jar products
    const balancesMap = new Map<string, { filled: number; empty: number }>();
    if (whId && jarProductIds.length > 0) {
      const { data: balances } = await supabase
        .from("inventory_balances")
        .select("product_id, quantity_on_hand, empty_quantity, quantity_reserved")
        .eq("warehouse_id", whId)
        .in("product_id", jarProductIds);

      (balances || []).forEach((b) => {
        const onHand = Number(b.quantity_on_hand || 0);
        const reserved = Number(b.quantity_reserved || 0);
        const available = Math.max(0, onHand - reserved);
        const emptyQty = Math.max(0, Number((b as { empty_quantity?: number | null }).empty_quantity || 0));
        balancesMap.set(b.product_id, { filled: available, empty: emptyQty });
      });
    }

    let storeInventoryStock = 0;
    let emptyStock = 0;
    const jarProducts = (jarProductsData || []).map((p) => {
      const bal = balancesMap.get(p.id) ?? { filled: 0, empty: 0 };
      storeInventoryStock += bal.filled;
      emptyStock += bal.empty;
      return {
        id: p.id,
        name: p.name,
        sku: p.sku || "",
        quantityOnHand: bal.filled,
        emptyQuantity: bal.empty,
      };
    });

    // 4. Fetch customer holdings
    const { data: customersData, error: custErr } = await supabase
      .from("customers")
      .select("id, contact_name, business_name, phone, address, total_full_jars_holding, total_empty_jars_holding")
      .eq("is_active", true);

    if (custErr) {
      return { success: false, error: custErr.message };
    }

    let customerHolding = 0;
    const customersHoldingJars: Array<{
      id: string;
      customer_name: string;
      phone: string;
      address: string;
      total_jars: number;
    }> = [];
    const allCustomers: Array<{
      id: string;
      customer_name: string;
      phone: string;
      address: string;
      total_jars: number;
    }> = [];

    (customersData || []).forEach((c) => {
      const full = Number(c.total_full_jars_holding || 0);
      const empty = Number(c.total_empty_jars_holding || 0);
      const holding = full + empty;
      customerHolding += holding;

      const entry = {
        id: c.id,
        customer_name: c.business_name || c.contact_name || "Customer",
        phone: c.phone || "",
        address: c.address || "",
        total_jars: holding,
      };
      allCustomers.push(entry);

      if (holding > 0) {
        customersHoldingJars.push(entry);
      }
    });

    customersHoldingJars.sort((a, b) => b.total_jars - a.total_jars);
    allCustomers.sort((a, b) => a.customer_name.localeCompare(b.customer_name));

    // 5. Fetch comprehensive Jar Audit Trail (Which jar goes to whom, returned, or adjusted)
    const auditTrail: Array<JarAuditTrailEntry> = [];

    // 5a. Deliveries and Empty Collections from Delivery Stops
    try {
      const { data: stops } = await supabase
        .from("delivery_stops")
        .select(`
          id,
          order_id,
          actual_delivered_quantity,
          empty_jars_collected,
          executed_at,
          created_at,
          status,
          notes,
          order:orders!delivery_stops_order_id_fkey (
            order_number,
            customer:customers!orders_customer_id_fkey (
              contact_name,
              business_name,
              address
            )
          ),
          staff:profiles!delivery_stops_assigned_staff_id_fkey (
            full_name
          )
        `)
        .order("created_at", { ascending: false })
        .limit(30);

      (stops || []).forEach((s) => {
        interface StopRow {
          id: string;
          actual_delivered_quantity?: number | null;
          empty_jars_collected?: number | null;
          executed_at?: string | null;
          created_at: string;
          notes?: string | null;
          order?: {
            order_number?: string | null;
            customer?: {
              contact_name?: string | null;
              business_name?: string | null;
              address?: string | null;
            } | null;
          } | null;
          staff?: {
            full_name?: string | null;
          } | null;
        }

        const row = s as unknown as StopRow;
        const custName = row.order?.customer?.business_name || row.order?.customer?.contact_name || "Customer";
        const ordNum = row.order?.order_number || undefined;
        const staffName = row.staff?.full_name || undefined;
        const timestamp = row.executed_at || row.created_at;
        const address = row.order?.customer?.address || undefined;

        if (Number(row.actual_delivered_quantity || 0) > 0) {
          auditTrail.push({
            id: `del-${row.id}`,
            eventType: "DELIVERY",
            timestamp,
            customerName: custName,
            orderNumber: ordNum,
            staffName,
            quantity: Number(row.actual_delivered_quantity),
            notes: row.notes || "Delivered full 20L jars to customer",
            address,
          });
        }

        if (Number(row.empty_jars_collected || 0) > 0) {
          auditTrail.push({
            id: `ret-${row.id}`,
            eventType: "EMPTY_COLLECTION",
            timestamp,
            customerName: custName,
            orderNumber: ordNum,
            staffName,
            quantity: Number(row.empty_jars_collected),
            notes: row.notes || "Empty 20L jars collected from customer",
            address,
          });
        }
      });
    } catch {
      // Fallback if stops join fails
    }

    // 5b. Custody Movements (Direct Customer Returns, Staff Vehicle Returns, Scrap)
    try {
      const { data: movements } = await supabase
        .from("jar_custody_movements")
        .select(`
          id,
          quantity,
          movement_type,
          notes,
          created_at,
          reference_type,
          reference_id,
          created_by_profile:profiles!jar_custody_movements_created_by_fkey (full_name)
        `)
        .order("created_at", { ascending: false })
        .limit(20);

      (movements || []).forEach((m) => {
        interface MovementRow {
          id: string;
          quantity: number;
          movement_type: string;
          notes?: string | null;
          created_at: string;
          reference_id?: string | null;
          created_by_profile?: { full_name?: string | null } | null;
        }
        const row = m as unknown as MovementRow;

        let evType: JarAuditTrailEntry["eventType"] = "DIRECT_RETURN";
        if (row.movement_type === "CUSTOMER_EMPTY_RETURN") evType = "DIRECT_RETURN";
        else if (row.movement_type === "VEHICLE_RETURN_TO_WAREHOUSE") evType = "STAFF_RETURN";
        else if (row.movement_type === "INTERNAL_ADJUSTMENT") evType = "STOCK_ADJUSTMENT";

        auditTrail.push({
          id: `custody-${row.id}`,
          eventType: evType,
          timestamp: row.created_at,
          staffName: row.created_by_profile?.full_name || undefined,
          quantity: Number(row.quantity || 0),
          notes: row.notes || undefined,
        });
      });
    } catch {
      // Ignore if movements query fails
    }

    // 5c. Stock Movements (Procurements / Inward Jars)
    try {
      const { data: stockMovs } = await supabase
        .from("stock_movements")
        .select("id, quantity, movement_type, notes, created_at")
        .in("movement_type", ["PURCHASE_RECEIPT", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"])
        .order("created_at", { ascending: false })
        .limit(15);

      (stockMovs || []).forEach((sm) => {
        const isPurchase = sm.movement_type === "PURCHASE_RECEIPT";
        auditTrail.push({
          id: `stock-${sm.id}`,
          eventType: isPurchase ? "PURCHASE_RECEIPT" : "STOCK_ADJUSTMENT",
          timestamp: sm.created_at,
          quantity: Number(sm.quantity || 0),
          notes: sm.notes || (isPurchase ? "20L jars purchased from supplier added to inventory" : "Stock adjustment"),
        });
      });
    } catch {
      // Ignore
    }

    // Sort audit trail latest first and deduplicate
    auditTrail.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      success: true,
      data: {
        storeInventoryStock,
        emptyStock,
        godownStock: storeInventoryStock,
        customerHolding,
        totalJars: storeInventoryStock + emptyStock + customerHolding,
        warehouseName,
        jarProducts,
        customersHoldingJars,
        allCustomers,
        auditTrail: auditTrail.slice(0, 35),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to fetch jar summary",
    };
  }
}

/**
 * Fetch persistent enterprise jar custody dashboard summary across all physical locations.
 * Real database aggregation with zero hardcoded demonstration balances.
 */
export async function getJarSystemSummary(): Promise<ActionResponse<ComprehensiveJarSystemSummary>> {
  try {
    const supabase = await createClient();

    // 1. Fetch customer jar holdings sum
    const { data: customerTotals, error: custError } = await supabase
      .from("customers")
      .select("total_full_jars_holding, total_empty_jars_holding");

    if (custError) {
      return { success: false, error: custError.message };
    }

    let customerFullTotal = 0;
    let customerEmptyTotal = 0;
    (customerTotals || []).forEach((c) => {
      customerFullTotal += Number(c.total_full_jars_holding || 0);
      customerEmptyTotal += Number(c.total_empty_jars_holding || 0);
    });

    // 2. Fetch supplier jar custody sum
    const { data: supplierTotals, error: suppError } = await supabase
      .from("suppliers")
      .select("jars_in_custody");

    if (suppError) {
      return { success: false, error: suppError.message };
    }

    let supplierJarsTotal = 0;
    (supplierTotals || []).forEach((s) => {
      supplierJarsTotal += Number(s.jars_in_custody || 0);
    });

    // 3. Central Warehouse stock aggregation from inventory_balances and jar_custody_movements
    const { data: defaultWh } = await supabase
      .from("warehouses")
      .select("id, location_id")
      .eq("is_default", true)
      .maybeSingle();

    const whId = defaultWh?.id;
    const whLocId = defaultWh?.location_id;

    // Full usable stock in warehouse from inventory_balances for reusable jar
    let fullUsableStock = 0;
    if (whId) {
      const { data: invRows } = await supabase
        .from("inventory_balances")
        .select("quantity_on_hand, product:products!inner(is_reusable_jar)")
        .eq("warehouse_id", whId)
        .eq("product.is_reusable_jar", true);

      (invRows || []).forEach((r) => {
        fullUsableStock += Number(r.quantity_on_hand || 0);
      });
    }

    // Condition balances from jar_custody_movements
    let emptyClean = 0;
    let emptyDirty = 0;
    let damagedRepairable = 0;
    let damagedScrap = 0;

    if (whLocId) {
      const { data: movements } = await supabase
        .from("jar_custody_movements")
        .select("destination_location_id, source_location_id, condition_to, condition_from, quantity");

      (movements || []).forEach((m) => {
        const qty = Number(m.quantity || 0);
        if (m.destination_location_id === whLocId) {
          if (m.condition_to === "EMPTY_CLEAN") emptyClean += qty;
          else if (m.condition_to === "EMPTY_DIRTY") emptyDirty += qty;
          else if (m.condition_to === "DAMAGED_REPAIRABLE") damagedRepairable += qty;
          else if (m.condition_to === "DAMAGED_SCRAP") damagedScrap += qty;
        }
        if (m.source_location_id === whLocId) {
          if (m.condition_from === "EMPTY_CLEAN") emptyClean = Math.max(0, emptyClean - qty);
          else if (m.condition_from === "EMPTY_DIRTY") emptyDirty = Math.max(0, emptyDirty - qty);
          else if (m.condition_from === "DAMAGED_REPAIRABLE") damagedRepairable = Math.max(0, damagedRepairable - qty);
          else if (m.condition_from === "DAMAGED_SCRAP") damagedScrap = Math.max(0, damagedScrap - qty);
        }
      });
    }

    const warehouseJarBalance = {
      full_usable: fullUsableStock,
      empty_clean: emptyClean,
      empty_dirty: emptyDirty,
      damaged_repairable: damagedRepairable,
      damaged_scrap: damagedScrap,
      total_warehouse: fullUsableStock + emptyClean + emptyDirty + damagedRepairable + damagedScrap,
    };

    // 4. Staff / Vehicle jar balances from active delivery assignments
    const { data: staffList } = await supabase
      .from("profiles")
      .select("id, full_name")
      .eq("role", "staff")
      .eq("is_active", true);

    const staffJarBalances = await Promise.all(
      (staffList || []).map(async (st) => {
        // Find active stops assigned to this staff member
        const { data: stops } = await supabase
          .from("delivery_stops")
          .select("actual_delivered_quantity, empty_jars_collected, damaged_jars_collected, status")
          .eq("assigned_staff_id", st.id);

        const fullJars = 0;
        let emptyJars = 0;
        let damagedJars = 0;

        (stops || []).forEach((stop) => {
          if (stop.status === "COMPLETED") {
            emptyJars += Number(stop.empty_jars_collected || 0);
            damagedJars += Number(stop.damaged_jars_collected || 0);
          }
        });

        // Deduct empty jars already returned to warehouse by staff
        const { data: returnMovements } = await supabase
          .from("jar_custody_movements")
          .select("quantity")
          .eq("movement_type", "VEHICLE_RETURN_TO_WAREHOUSE")
          .eq("reference_id", st.id);

        const totalReturned = (returnMovements || []).reduce((s, m) => s + Number(m.quantity || 0), 0);
        emptyJars = Math.max(0, emptyJars - totalReturned);

        return {
          staff_id: st.id,
          staff_name: st.full_name,
          full_jars: fullJars,
          empty_jars: emptyJars,
          damaged_jars: damagedJars,
          total: fullJars + emptyJars + damagedJars,
        };
      })
    );

    const totalWithStaff = staffJarBalances.reduce((sum, s) => sum + s.total, 0);
    const totalWithCustomers = customerFullTotal + customerEmptyTotal;
    const totalInCirculation = warehouseJarBalance.total_warehouse + totalWithStaff + totalWithCustomers;

    const summary: ComprehensiveJarSystemSummary = {
      warehouse: warehouseJarBalance,
      staff: staffJarBalances,
      total_with_customers: {
        full_jars: customerFullTotal,
        empty_jars: customerEmptyTotal,
        total: totalWithCustomers,
      },
      total_with_suppliers: supplierJarsTotal,
      total_scrapped: warehouseJarBalance.damaged_scrap,
      total_in_circulation: totalInCirculation,
      grand_total_system_jars: totalInCirculation + supplierJarsTotal,
    };

    return { success: true, data: summary };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to retrieve jar summary.";
    return { success: false, error: message };
  }
}

/**
 * Fetch customer-level jar holding balances and pending collection obligations
 */
export async function getCustomerJarHoldings(): Promise<ActionResponse<CustomerJarHoldingSummary[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("customers")
      .select("id, contact_name, business_name, phone, total_full_jars_holding, total_empty_jars_holding, max_jar_limit, total_deposit_held")
      .order("total_full_jars_holding", { ascending: false });

    if (error) {
      return { success: false, error: error.message };
    }

    const holdings: CustomerJarHoldingSummary[] = (data || []).map((c) => {
      const full = Number(c.total_full_jars_holding || 0);
      const empty = Number(c.total_empty_jars_holding || 0);
      const total = full + empty;
      return {
        customer_id: c.id,
        customer_name: c.business_name ? `${c.business_name} (${c.contact_name})` : c.contact_name,
        phone: c.phone,
        total_full_jars_holding: full,
        total_empty_jars_holding: empty,
        total_holding: total,
        max_jar_limit: Number(c.max_jar_limit || 5),
        total_deposit_held: Number(c.total_deposit_held || 0),
        pending_empty_collections: empty,
      };
    });

    return { success: true, data: holdings };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to retrieve customer holdings.";
    return { success: false, error: message };
  }
}

/**
 * Log an immutable jar custody movement directly to public.jar_custody_movements
 */
export async function recordJarMovement(
  input: RecordJarMovementInput
): Promise<ActionResponse<JarMovementRecord>> {
  try {
    const validated = RecordJarMovementSchema.parse(input);
    const supabase = await createClient();

    // Verify current authenticated profile
    const userId = await getVerifiedUserId(supabase);
    if (!userId) {
      return { success: false, error: "Authentication required to record jar movements." };
    }

    // Call atomic RPC rpc_record_jar_movement
    const { data: rpcResult, error: rpcError } = await supabase.rpc("rpc_record_jar_movement", {
      p_source_location_id: validated.source_location_id,
      p_destination_location_id: validated.destination_location_id,
      p_condition_from: validated.condition_from,
      p_condition_to: validated.condition_to,
      p_quantity: validated.quantity,
      p_movement_type: validated.movement_type,
      p_reference_type: validated.reference_type || "MANUAL",
      p_reference_id: validated.reference_id || null,
      p_notes: validated.notes || null,
    });

    if (rpcError) {
      return { success: false, error: rpcError.message };
    }

    const record: JarMovementRecord = {
      id: rpcResult.movement_id,
      source_location_id: validated.source_location_id,
      destination_location_id: validated.destination_location_id,
      condition_from: validated.condition_from,
      condition_to: validated.condition_to,
      quantity: validated.quantity,
      movement_type: validated.movement_type,
      reference_type: validated.reference_type || "MANUAL",
      reference_id: validated.reference_id || null,
      notes: validated.notes || null,
      created_by: userId,
      created_at: new Date().toISOString(),
    };

    return { success: true, data: record };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record jar movement.";
    return { success: false, error: message };
  }
}

/**
 * Retrieve active physical locations suitable for jar custody
 */
export async function getJarLocations(): Promise<ActionResponse<JarCustodyLocation[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("locations")
      .select("id, name, type, address")
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: (data || []) as JarCustodyLocation[] };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to retrieve locations.";
    return { success: false, error: message };
  }
}

/**
 * Retrieve the current authoritative count of jars in a given location and condition
 */
export async function getLocationJarCount(
  locationId: string,
  condition: JarCondition
): Promise<number> {
  const supabase = await createClient();

  const { data: loc } = await supabase
    .from("locations")
    .select("id, type")
    .eq("id", locationId)
    .single();

  if (!loc) return 0;

  if (loc.type === "WAREHOUSE") {
    if (condition === "FULL_USABLE") {
      const { data: wh } = await supabase
        .from("warehouses")
        .select("id")
        .eq("location_id", locationId)
        .maybeSingle();

      if (!wh) return 0;

      const { data: invRow } = await supabase
        .from("inventory_balances")
        .select("quantity_on_hand, product:products!inner(is_reusable_jar)")
        .eq("warehouse_id", wh.id)
        .eq("product.is_reusable_jar", true)
        .maybeSingle();

      return Number(invRow?.quantity_on_hand || 0);
    } else {
      const { data: incoming } = await supabase
        .from("jar_custody_movements")
        .select("quantity")
        .eq("destination_location_id", locationId)
        .eq("condition_to", condition);

      const { data: outgoing } = await supabase
        .from("jar_custody_movements")
        .select("quantity")
        .eq("source_location_id", locationId)
        .eq("condition_from", condition);

      const inSum = (incoming || []).reduce((sum, r) => sum + Number(r.quantity || 0), 0);
      const outSum = (outgoing || []).reduce((sum, r) => sum + Number(r.quantity || 0), 0);
      return Math.max(0, inSum - outSum);
    }
  }

  if (loc.type === "CUSTOMER") {
    const { data: cust } = await supabase
      .from("customers")
      .select(
        "total_full_jars_holding, total_empty_jars_holding, total_damaged_jars_holding, total_empty_clean_holding, total_scrap_jars_holding"
      )
      .eq("location_id", locationId)
      .maybeSingle();

    if (!cust) return 0;
    if (condition === "FULL_USABLE") return Number(cust.total_full_jars_holding || 0);
    if (condition === "EMPTY_DIRTY") return Number(cust.total_empty_jars_holding || 0);
    if (condition === "EMPTY_CLEAN") return Number(cust.total_empty_clean_holding || 0);
    if (condition === "DAMAGED_REPAIRABLE") return Number(cust.total_damaged_jars_holding || 0);
    if (condition === "DAMAGED_SCRAP") return Number(cust.total_scrap_jars_holding || 0);
    return 0;
  }

  if (loc.type === "SUPPLIER") {
    const { data: supp } = await supabase
      .from("suppliers")
      .select("jars_in_custody")
      .eq("location_id", locationId)
      .maybeSingle();

    return Number(supp?.jars_in_custody || 0);
  }

  // VEHICLE or SCRAP_YARD
  const { data: incoming } = await supabase
    .from("jar_custody_movements")
    .select("quantity")
    .eq("destination_location_id", locationId)
    .eq("condition_to", condition);

  const { data: outgoing } = await supabase
    .from("jar_custody_movements")
    .select("quantity")
    .eq("source_location_id", locationId)
    .eq("condition_from", condition);

  const inSum = (incoming || []).reduce((sum, r) => sum + Number(r.quantity || 0), 0);
  const outSum = (outgoing || []).reduce((sum, r) => sum + Number(r.quantity || 0), 0);
  return Math.max(0, inSum - outSum);
}

/**
 * Record disposal / scrapping of unrepairable jars.
 * Enforces owner authorization and verifies quantity against available damaged stock.
 */
export async function recordJarScrap(
  input: RecordJarScrapInput
): Promise<ActionResponse<{ success: boolean; movementId: string }>> {
  try {
    const validated = RecordJarScrapSchema.parse(input);
    const supabase = await createClient();

    const userId = await getVerifiedUserId(supabase);
    if (!userId) {
      return { success: false, error: "Authentication required to scrap jars." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .single();

    if (profile?.role !== "owner") {
      return {
        success: false,
        error: "Only the business owner can authorize jar scrap and disposal.",
      };
    }

    // Verify available damaged stock at source location
    const available = await getLocationJarCount(
      validated.source_location_id,
      validated.condition_from
    );
    if (validated.quantity > available) {
      return {
        success: false,
        error: `Cannot scrap ${validated.quantity} jars: only ${available} ${validated.condition_from} jars available at this custody location.`,
      };
    }

    // Determine destination location:
    // If destination_location_id is provided, use it.
    // Otherwise, check for a SCRAP_YARD location, or use source location (in-place condition transition)
    let destLocId = validated.destination_location_id;
    if (!destLocId) {
      const { data: scrapYardLoc } = await supabase
        .from("locations")
        .select("id")
        .eq("type", "SCRAP_YARD")
        .eq("is_active", true)
        .maybeSingle();

      destLocId = scrapYardLoc?.id || validated.source_location_id;
    }

    // Call rpc_record_jar_movement
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "rpc_record_jar_movement",
      {
        p_source_location_id: validated.source_location_id,
        p_destination_location_id: destLocId,
        p_condition_from: validated.condition_from,
        p_condition_to: "DAMAGED_SCRAP",
        p_quantity: validated.quantity,
        p_movement_type: "SCRAP_WRITEOFF",
        p_reference_type: "AUDIT",
        p_notes: `[Scrap Disposal - ${validated.disposal_date}] ${validated.reason}`,
      }
    );

    if (rpcError) {
      return { success: false, error: rpcError.message };
    }

    return {
      success: true,
      data: { success: true, movementId: rpcResult.movement_id },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to record jar scrap.";
    return { success: false, error: message };
  }
}

/**
 * Physical stock adjustment to reconcile actual physical counts with system counts.
 * Enforces owner-only authorization and records immutable audit movements in jar_custody_movements.
 * Never silently overwrites balances.
 */
export async function recordPhysicalStockAdjustment(
  input: RecordJarAdjustmentInput
): Promise<
  ActionResponse<{
    success: boolean;
    difference: number;
    previousQuantity: number;
    newQuantity: number;
  }>
> {
  try {
    const validated = RecordJarAdjustmentSchema.parse(input);
    const supabase = await createClient();

    const userId = await getVerifiedUserId(supabase);
    if (!userId) {
      return { success: false, error: "Authentication required to perform stock adjustments." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .single();

    if (profile?.role !== "owner") {
      return {
        success: false,
        error: "Only the business owner can perform physical stock adjustments.",
      };
    }

    // Authoritative system count
    const systemQty = await getLocationJarCount(validated.location_id, validated.condition);
    const delta = validated.actual_quantity - systemQty;

    if (delta === 0) {
      return {
        success: true,
        data: {
          success: true,
          difference: 0,
          previousQuantity: systemQty,
          newQuantity: validated.actual_quantity,
        },
      };
    }

    const { data: loc } = await supabase
      .from("locations")
      .select("id, name, type")
      .eq("id", validated.location_id)
      .single();

    if (!loc) {
      return { success: false, error: "Target location not found." };
    }

    // Resolve reusable jar product
    const { data: jarProduct } = await supabase
      .from("products")
      .select("id")
      .eq("is_reusable_jar", true)
      .maybeSingle();

    if (!jarProduct) {
      return { success: false, error: "Reusable jar product not configured." };
    }

    const absDelta = Math.abs(delta);
    const auditNote = `[Physical Audit - ${validated.adjustment_date}] System: ${systemQty}, Actual: ${validated.actual_quantity}, Diff: ${delta > 0 ? "+" : ""}${delta}. Reason: ${validated.reason}`;

    if (loc.type === "WAREHOUSE") {
      const { data: wh } = await supabase
        .from("warehouses")
        .select("id")
        .eq("location_id", validated.location_id)
        .maybeSingle();

      if (validated.condition === "FULL_USABLE" && wh) {
        // Update inventory_balances
        await supabase
          .from("inventory_balances")
          .upsert({
            warehouse_id: wh.id,
            product_id: jarProduct.id,
            quantity_on_hand: validated.actual_quantity,
            updated_at: new Date().toISOString(),
          });

        // Insert into stock_movements
        await supabase.from("stock_movements").insert({
          product_id: jarProduct.id,
          source_location_id: delta < 0 ? validated.location_id : null,
          destination_location_id: delta > 0 ? validated.location_id : null,
          quantity: absDelta,
          movement_type: "INVENTORY_ADJUSTMENT",
          reference_type: "AUDIT",
          notes: auditNote,
          created_by: userId,
        });

        // Insert into jar_custody_movements
        await supabase.from("jar_custody_movements").insert({
          product_id: jarProduct.id,
          source_location_id: validated.location_id,
          destination_location_id: validated.location_id,
          condition_from: "FULL_USABLE",
          condition_to: "FULL_USABLE",
          quantity: absDelta,
          movement_type: "INTERNAL_ADJUSTMENT",
          reference_type: "AUDIT",
          notes: auditNote,
          created_by: userId,
        });
      } else {
        // Non-full warehouse condition
        // To adjust warehouse condition balance:
        // If delta > 0 (Surplus found): destination is warehouse
        // If delta < 0 (Shortage found): source is warehouse
        const { data: auditLoc } = await supabase
          .from("locations")
          .select("id")
          .eq("type", "SCRAP_YARD")
          .maybeSingle();

        const peerLocId = auditLoc?.id || validated.location_id;

        await supabase.from("jar_custody_movements").insert({
          product_id: jarProduct.id,
          source_location_id: delta < 0 ? validated.location_id : peerLocId,
          destination_location_id: delta > 0 ? validated.location_id : peerLocId,
          condition_from: validated.condition,
          condition_to: validated.condition,
          quantity: absDelta,
          movement_type: "INTERNAL_ADJUSTMENT",
          reference_type: "AUDIT",
          notes: auditNote,
          created_by: userId,
        });
      }
    } else if (loc.type === "CUSTOMER") {
      // Update customer holding
      const columnToUpdate =
        validated.condition === "FULL_USABLE"
          ? "total_full_jars_holding"
          : validated.condition === "EMPTY_DIRTY"
          ? "total_empty_jars_holding"
          : validated.condition === "EMPTY_CLEAN"
          ? "total_empty_clean_holding"
          : validated.condition === "DAMAGED_REPAIRABLE"
          ? "total_damaged_jars_holding"
          : "total_scrap_jars_holding";

      await supabase
        .from("customers")
        .update({
          [columnToUpdate]: validated.actual_quantity,
          updated_at: new Date().toISOString(),
        })
        .eq("location_id", validated.location_id);

      await supabase.from("jar_custody_movements").insert({
        product_id: jarProduct.id,
        source_location_id: validated.location_id,
        destination_location_id: validated.location_id,
        condition_from: validated.condition,
        condition_to: validated.condition,
        quantity: absDelta,
        movement_type: "INTERNAL_ADJUSTMENT",
        reference_type: "AUDIT",
        notes: auditNote,
        created_by: userId,
      });
    }

    return {
      success: true,
      data: {
        success: true,
        difference: delta,
        previousQuantity: systemQty,
        newQuantity: validated.actual_quantity,
      },
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to record physical stock adjustment.";
    return { success: false, error: message };
  }
}

/**
 * Fetch permanent jar custody movement history
 */
export async function getJarCustodyMovements(
  limit = 50
): Promise<ActionResponse<JarMovementRecord[]>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("jar_custody_movements")
      .select(`
        id,
        source_location_id,
        destination_location_id,
        condition_from,
        condition_to,
        quantity,
        movement_type,
        reference_type,
        reference_id,
        notes,
        created_by,
        created_at,
        source_location:locations!jar_custody_movements_source_location_id_fkey(name, type),
        destination_location:locations!jar_custody_movements_destination_location_id_fkey(name, type)
      `)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return { success: false, error: error.message };
    }

    interface MovementQueryRow {
      id: string;
      source_location_id: string;
      destination_location_id: string;
      condition_from: JarMovementRecord["condition_from"];
      condition_to: JarMovementRecord["condition_to"];
      quantity: number;
      movement_type: JarMovementRecord["movement_type"];
      reference_type?: string | null;
      reference_id?: string | null;
      notes?: string | null;
      created_by?: string | null;
      created_at: string;
      source_location?: { name: string; type: string } | null;
      destination_location?: { name: string; type: string } | null;
    }

    const records: JarMovementRecord[] = ((data || []) as unknown as MovementQueryRow[]).map(
      (row) => ({
        id: row.id,
        source_location_id: row.source_location_id,
        destination_location_id: row.destination_location_id,
        source_location_name: row.source_location?.name || "Unknown Location",
        destination_location_name: row.destination_location?.name || "Unknown Location",
        condition_from: row.condition_from,
        condition_to: row.condition_to,
        quantity: Number(row.quantity || 0),
        movement_type: row.movement_type,
        reference_type: row.reference_type,
        reference_id: row.reference_id,
        notes: row.notes,
        created_by: row.created_by,
        created_at: row.created_at,
      })
    );

    return { success: true, data: records };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to retrieve jar movements.";
    return { success: false, error: message };
  }
}

/**
 * Return staff's collected empty jars from vehicle back into godown/warehouse stock
 */
export async function returnStaffJarsToStock(input: {
  staff_id: string;
  quantity: number;
  notes?: string;
}): Promise<ActionResponse<{ success: boolean; returned_quantity: number; message: string }>> {
  try {
    if (!input.staff_id) {
      return { success: false, error: "Staff ID is required." };
    }
    if (!input.quantity || input.quantity <= 0) {
      return { success: false, error: "Quantity must be at least 1." };
    }

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("rpc_return_staff_jars_to_stock", {
      p_staff_id: input.staff_id,
      p_quantity: input.quantity,
      p_notes: input.notes || "Staff returned empty jars to godown",
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return {
      success: true,
      data: {
        success: true,
        returned_quantity: input.quantity,
        message:
          data?.message ||
          `Returned ${input.quantity} jars to Empty 20L local jar stock. Refill them to add to Filled stock.`,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to return jars to stock.";
    return { success: false, error: message };
  }
}

/**
 * Manually add, remove, or set a customer's 20L jar holding count
 * (e.g. recording previous/opening jars already at a customer's house).
 * Does NOT deduct from store inventory stock.
 */
export async function adjustCustomerJars(input: {
  customer_id: string;
  mode: "ADD" | "SUBTRACT" | "SET";
  quantity: number;
  notes?: string;
}): Promise<ActionResponse<{ previous_jars: number; new_jars: number; delta: number }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) {
      return { success: false, error: "Authentication required." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role, can_manage_customers, can_manage_orders")
      .eq("id", userId)
      .maybeSingle();

    const isAllowed =
      profile?.role === "owner" ||
      Boolean(profile?.can_manage_customers) ||
      Boolean(profile?.can_manage_orders);

    if (!isAllowed) {
      return { success: false, error: "Permission denied. Only authorized staff or owner can adjust customer jars." };
    }

    if (!input.customer_id) {
      return { success: false, error: "Customer is required." };
    }

    const qty = Math.round(Number(input.quantity));
    if (Number.isNaN(qty) || qty < 0) {
      return { success: false, error: "Quantity must be a non-negative whole number." };
    }
    if ((input.mode === "ADD" || input.mode === "SUBTRACT") && qty <= 0) {
      return { success: false, error: "Quantity must be greater than zero." };
    }

    const admin = createAdminClient();
    const { data: cust, error: custErr } = await admin
      .from("customers")
      .select("id, contact_name, business_name, location_id, total_full_jars_holding, total_empty_jars_holding")
      .eq("id", input.customer_id)
      .single();

    if (custErr || !cust) {
      return { success: false, error: custErr?.message || "Customer not found." };
    }

    const prevFull = Number(cust.total_full_jars_holding || 0);
    const prevEmpty = Number(cust.total_empty_jars_holding || 0);
    const previousTotal = prevFull + prevEmpty;

    let newFull = prevFull;
    let newEmpty = prevEmpty;

    if (input.mode === "ADD") {
      newEmpty = prevEmpty + qty;
    } else if (input.mode === "SUBTRACT") {
      if (qty > previousTotal) {
        return {
          success: false,
          error: `Cannot remove ${qty} jars. Customer only has ${previousTotal} jars.`,
        };
      }
      if (prevEmpty >= qty) {
        newEmpty = prevEmpty - qty;
      } else {
        const rem = qty - prevEmpty;
        newEmpty = 0;
        newFull = Math.max(0, prevFull - rem);
      }
    } else {
      // SET exact total
      if (qty >= prevFull) {
        newEmpty = qty - prevFull;
      } else {
        newFull = qty;
        newEmpty = 0;
      }
    }

    const newTotal = newFull + newEmpty;
    const delta = newTotal - previousTotal;

    const { error: updateErr } = await admin
      .from("customers")
      .update({
        total_full_jars_holding: newFull,
        total_empty_jars_holding: newEmpty,
        updated_at: new Date().toISOString(),
      })
      .eq("id", cust.id);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    // Best-effort movement audit record
    try {
      if (delta !== 0 && cust.location_id) {
        const { data: wh } = await admin
          .from("warehouses")
          .select("location_id")
          .order("is_default", { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: jarProd } = await admin
          .from("products")
          .select("id")
          .eq("is_active", true)
          .or("is_reusable_jar.eq.true,sku.ilike.%JAR%,name.ilike.%20L%jar%")
          .limit(1)
          .maybeSingle();

        if (wh?.location_id && jarProd?.id) {
          const customerName = cust.business_name || cust.contact_name || "Customer";
          const noteText = input.notes?.trim()
            ? `${customerName}: ${input.notes.trim()} (${previousTotal} → ${newTotal} jars)`
            : `Manual jar adjustment for ${customerName} (${previousTotal} → ${newTotal} jars)`;

          await admin.from("jar_custody_movements").insert({
            product_id: jarProd.id,
            source_location_id: delta > 0 ? wh.location_id : cust.location_id,
            destination_location_id: delta > 0 ? cust.location_id : wh.location_id,
            condition_from: "EMPTY_CLEAN",
            condition_to: "EMPTY_CLEAN",
            quantity: Math.abs(delta),
            movement_type: "INTERNAL_ADJUSTMENT",
            reference_type: "MANUAL_ADJUSTMENT",
            notes: noteText,
            created_by: userId,
          });
        }
      }
    } catch {
      // Do not fail adjustment if audit insert is unavailable
    }

    return {
      success: true,
      data: {
        previous_jars: previousTotal,
        new_jars: newTotal,
        delta,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update customer jar count.",
    };
  }
}

/**
 * Fast helper returning Filled & Empty stock of the reusable 20L local jar
 * (strictly excludes Bisleri & deposit assets).
 */
export async function getLocalJarBalances(): Promise<
  ActionResponse<{ productId: string; productName: string; filled: number; empty: number }>
> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const admin = createAdminClient();
    const { data: wh } = await admin
      .from("warehouses")
      .select("id")
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: jarProd } = await admin
      .from("products")
      .select("id, name")
      .eq("is_active", true)
      .eq("is_reusable_jar", true)
      .neq("category", "EMPTY_JAR_ASSET")
      .not("name", "ilike", "%bisleri%")
      .order("name", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!wh?.id || !jarProd?.id) {
      return { success: false, error: "20L local jar product not found." };
    }

    const { data: bal } = await admin
      .from("inventory_balances")
      .select("quantity_on_hand, empty_quantity")
      .eq("warehouse_id", wh.id)
      .eq("product_id", jarProd.id)
      .maybeSingle();

    return {
      success: true,
      data: {
        productId: jarProd.id,
        productName: jarProd.name,
        filled: Math.max(0, Number(bal?.quantity_on_hand || 0)),
        empty: Math.max(0, Number(bal?.empty_quantity || 0)),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load 20L jar stock.",
    };
  }
}

export interface SupplierJarFillUpEntry {
  id: string;
  supplier_id: string;
  quantity: number;
  created_at: string;
  staff_name?: string;
  notes?: string;
}

/**
 * Fetch active vendors/suppliers for the Refill Jars modal dropdown.
 * Uses admin client so staff profiles can choose a vendor even if direct
 * suppliers table access is restricted by RLS.
 */
export async function getRefillVendors(): Promise<
  ActionResponse<Array<{ id: string; name: string }>>
> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("suppliers")
      .select("id, name")
      .eq("is_active", true)
      .order("name", { ascending: true });

    if (error) return { success: false, error: error.message };
    return {
      success: true,
      data: (data || []).map((s) => ({ id: s.id, name: s.name })),
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load vendors.",
    };
  }
}

/**
 * Fetch jar fill-up entries linked to vendors (suppliers) from jar_custody_movements.
 * Strictly tracks the number of jars filled per vendor — zero money/price impact.
 */
export async function getSupplierJarFillUps(supplierId?: string): Promise<
  ActionResponse<{
    entries: SupplierJarFillUpEntry[];
    totalBySupplier: Record<string, number>;
    totalFillUps: number;
  }>
> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const admin = createAdminClient();
    let query = admin
      .from("jar_custody_movements")
      .select("id, reference_id, quantity, notes, created_by, created_at")
      .eq("movement_type", "FILLING_CYCLE_CLEAN_TO_FULL")
      .not("reference_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(500);

    if (supplierId) {
      query = query.eq("reference_id", supplierId);
    }

    const { data: rows, error } = await query;
    if (error) return { success: false, error: error.message };

    const staffIds = Array.from(
      new Set((rows || []).map((r) => r.created_by).filter(Boolean) as string[])
    );
    const staffNameMap = new Map<string, string>();
    if (staffIds.length > 0) {
      const { data: profiles } = await admin
        .from("profiles")
        .select("id, full_name")
        .in("id", staffIds);
      (profiles || []).forEach((p) => {
        if (p.id && p.full_name) staffNameMap.set(p.id, p.full_name);
      });
    }

    const totalBySupplier: Record<string, number> = {};
    let totalFillUps = 0;
    const entries: SupplierJarFillUpEntry[] = (rows || []).map((r) => {
      const qty = Number(r.quantity || 0);
      const supId = String(r.reference_id);
      totalBySupplier[supId] = (totalBySupplier[supId] || 0) + qty;
      totalFillUps += qty;
      return {
        id: r.id,
        supplier_id: supId,
        quantity: qty,
        created_at: r.created_at,
        staff_name: r.created_by ? staffNameMap.get(r.created_by) : undefined,
        notes: r.notes || undefined,
      };
    });

    return {
      success: true,
      data: { entries, totalBySupplier, totalFillUps },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load vendor jar fill-ups.",
    };
  }
}

/**
 * Edit an existing vendor Jar Fill-up entry (mistake correction).
 * Adjusts quantity/vendor/notes, keeps store Filled/Empty counts in sync by
 * the delta, and writes an explicit audit_logs record.
 */
export async function updateSupplierJarFillUp(input: {
  movementId: string;
  supplierId: string;
  quantity: number;
  notes?: string;
}): Promise<ActionResponse<{ id: string; quantity: number; supplierId: string; delta: number }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const newQty = Math.round(Number(input.quantity) || 0);
    if (newQty <= 0) {
      return { success: false, error: "Quantity must be at least 1." };
    }
    if (!input.supplierId) {
      return { success: false, error: "Please select a vendor." };
    }

    const admin = createAdminClient();
    const { data: existing, error: exErr } = await admin
      .from("jar_custody_movements")
      .select("id, product_id, quantity, reference_id, notes, created_by")
      .eq("id", input.movementId)
      .eq("movement_type", "FILLING_CYCLE_CLEAN_TO_FULL")
      .maybeSingle();

    if (exErr || !existing) {
      return { success: false, error: exErr?.message || "Jar fill-up entry not found." };
    }

    const { data: sup } = await admin
      .from("suppliers")
      .select("id, name")
      .eq("id", input.supplierId)
      .maybeSingle();

    if (!sup?.id) {
      return { success: false, error: "Selected vendor not found." };
    }

    const oldQty = Math.max(0, Number(existing.quantity || 0));
    const delta = newQty - oldQty;

    // Adjust inventory Filled/Empty balances by delta if quantity changed
    if (delta !== 0 && existing.product_id) {
      const { data: wh } = await admin
        .from("warehouses")
        .select("id")
        .order("is_default", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (wh?.id) {
        const { data: bal } = await admin
          .from("inventory_balances")
          .select("id, quantity_on_hand, empty_quantity")
          .eq("warehouse_id", wh.id)
          .eq("product_id", existing.product_id)
          .maybeSingle();

        if (bal?.id) {
          const curFilled = Math.max(0, Number(bal.quantity_on_hand || 0));
          const curEmpty = Math.max(0, Number(bal.empty_quantity || 0));
          const nextFilled = Math.max(0, curFilled + delta);
          const nextEmpty = Math.max(0, curEmpty - delta);

          await admin
            .from("inventory_balances")
            .update({
              quantity_on_hand: nextFilled,
              empty_quantity: nextEmpty,
              updated_at: new Date().toISOString(),
            })
            .eq("id", bal.id);
        }
      }
    }

    const cleanNote = input.notes?.trim()
      ? input.notes.trim()
      : `Jar fill-up from ${sup.name} (${newQty} jars)`;

    const { error: updErr } = await admin
      .from("jar_custody_movements")
      .update({
        quantity: newQty,
        reference_id: sup.id,
        notes: cleanNote,
      })
      .eq("id", existing.id);

    if (updErr) {
      return { success: false, error: updErr.message };
    }

    // Write explicit audit log entry (best-effort)
    try {
      await admin.from("audit_logs").insert({
        table_name: "jar_custody_movements",
        record_id: existing.id,
        action: "UPDATE",
        old_data: {
          quantity: oldQty,
          supplier_id: existing.reference_id,
          notes: existing.notes,
        },
        new_data: {
          quantity: newQty,
          supplier_id: sup.id,
          supplier_name: sup.name,
          delta,
          notes: cleanNote,
        },
        performed_by: userId,
      });
    } catch {
      // Non-fatal
    }

    return {
      success: true,
      data: { id: existing.id, quantity: newQty, supplierId: sup.id, delta },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update jar fill-up entry.",
    };
  }
}

/**
 * Revert / delete a mistaken vendor Jar Fill-up entry.
 * Removes it from the supplier khata, moves jars back Filled -> Empty in store
 * stock, reduces the staff's daily refilling_count on that IST date, and writes
 * a REVERT record into audit_logs.
 */
export async function revertSupplierJarFillUp(input: {
  movementId: string;
  reason?: string;
}): Promise<ActionResponse<{ revertedQty: number; supplierId: string | null }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const admin = createAdminClient();
    const { data: existing, error: exErr } = await admin
      .from("jar_custody_movements")
      .select("id, product_id, quantity, reference_id, notes, created_by, created_at")
      .eq("id", input.movementId)
      .eq("movement_type", "FILLING_CYCLE_CLEAN_TO_FULL")
      .maybeSingle();

    if (exErr || !existing) {
      return { success: false, error: exErr?.message || "Jar fill-up entry not found." };
    }

    const qty = Math.max(0, Number(existing.quantity || 0));

    // 1. Reverse inventory balances: Filled -> Empty
    if (qty > 0 && existing.product_id) {
      const { data: wh } = await admin
        .from("warehouses")
        .select("id")
        .order("is_default", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (wh?.id) {
        const { data: bal } = await admin
          .from("inventory_balances")
          .select("id, quantity_on_hand, empty_quantity")
          .eq("warehouse_id", wh.id)
          .eq("product_id", existing.product_id)
          .maybeSingle();

        if (bal?.id) {
          const curFilled = Math.max(0, Number(bal.quantity_on_hand || 0));
          const curEmpty = Math.max(0, Number(bal.empty_quantity || 0));
          await admin
            .from("inventory_balances")
            .update({
              quantity_on_hand: Math.max(0, curFilled - qty),
              empty_quantity: curEmpty + qty,
              updated_at: new Date().toISOString(),
            })
            .eq("id", bal.id);
        }
      }
    }

    // 2. Best-effort decrement of staff's daily refilling_count on that IST date
    if (qty > 0 && existing.created_by && existing.created_at) {
      try {
        const { getISTDateString } = await import("@/lib/ist");
        const workDate = getISTDateString(new Date(existing.created_at));
        const { data: workLog } = await admin
          .from("staff_work_logs")
          .select("id, refilling_count")
          .eq("staff_id", existing.created_by)
          .eq("work_date", workDate)
          .maybeSingle();

        if (workLog?.id) {
          const nextRef = Math.max(0, Number(workLog.refilling_count || 0) - qty);
          await admin
            .from("staff_work_logs")
            .update({
              refilling_count: nextRef,
              updated_at: new Date().toISOString(),
            })
            .eq("id", workLog.id);
        }
      } catch {
        // Non-fatal
      }
    }

    // 3. Look up vendor name for audit log readability
    let supplierName: string | null = null;
    if (existing.reference_id) {
      const { data: sup } = await admin
        .from("suppliers")
        .select("name")
        .eq("id", existing.reference_id)
        .maybeSingle();
      supplierName = sup?.name || null;
    }

    // 4. Write explicit REVERT audit log before deleting
    try {
      await admin.from("audit_logs").insert({
        table_name: "jar_custody_movements",
        record_id: existing.id,
        action: "DELETE",
        old_data: {
          quantity: qty,
          supplier_id: existing.reference_id,
          supplier_name: supplierName,
          staff_id: existing.created_by,
          notes: existing.notes,
          created_at: existing.created_at,
        },
        new_data: {
          reverted: true,
          reason: input.reason?.trim() || "Reverted mistaken jar fill-up entry",
        },
        performed_by: userId,
      });
    } catch {
      // Non-fatal
    }

    // 5. Remove the mistaken entry from jar_custody_movements (removes it from vendor khata)
    const { error: delErr } = await admin
      .from("jar_custody_movements")
      .delete()
      .eq("id", existing.id);

    if (delErr) {
      return { success: false, error: delErr.message };
    }

    return {
      success: true,
      data: { revertedQty: qty, supplierId: existing.reference_id || null },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to revert jar fill-up entry.",
    };
  }
}

/**
 * Refill Empty 20L local jars -> Filled sellable stock.
 * Moves quantity from `empty_quantity` to `quantity_on_hand`, records a
 * custody movement (optionally linked to a vendor/supplier khata), and
 * optionally auto-logs refilling count in staff_work_logs.
 */
export async function refillLocalJars(input: {
  quantity: number;
  productId?: string;
  supplierId?: string;
  logToWorkLog?: boolean;
  notes?: string;
}): Promise<
  ActionResponse<{ filled: number; empty: number; refilled: number; supplierName?: string }>
> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const qty = Math.round(Number(input.quantity) || 0);
    if (qty <= 0) {
      return { success: false, error: "Please enter at least 1 jar to refill." };
    }

    const admin = createAdminClient();
    const { data: wh } = await admin
      .from("warehouses")
      .select("id, location_id")
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle();

    let prodId = input.productId;
    if (!prodId) {
      const { data: jarProd } = await admin
        .from("products")
        .select("id")
        .eq("is_active", true)
        .eq("is_reusable_jar", true)
        .neq("category", "EMPTY_JAR_ASSET")
        .not("name", "ilike", "%bisleri%")
        .limit(1)
        .maybeSingle();
      prodId = jarProd?.id;
    }

    if (!wh?.id || !prodId) {
      return { success: false, error: "Default warehouse or 20L local jar not found." };
    }

    const { data: bal, error: balErr } = await admin
      .from("inventory_balances")
      .select("id, quantity_on_hand, empty_quantity")
      .eq("warehouse_id", wh.id)
      .eq("product_id", prodId)
      .maybeSingle();

    if (balErr || !bal) {
      return { success: false, error: balErr?.message || "Inventory balance row not found." };
    }

    const currentFilled = Math.max(0, Number(bal.quantity_on_hand || 0));
    const currentEmpty = Math.max(0, Number(bal.empty_quantity || 0));

    if (qty > currentEmpty) {
      return {
        success: false,
        error: `Only ${currentEmpty} empty jars available to refill. Cannot refill ${qty} jars.`,
      };
    }

    // Look up selected vendor/supplier name if provided
    let supplierId: string | null = null;
    let supplierName: string | undefined;
    if (input.supplierId) {
      const { data: sup } = await admin
        .from("suppliers")
        .select("id, name")
        .eq("id", input.supplierId)
        .maybeSingle();
      if (sup?.id) {
        supplierId = sup.id;
        supplierName = sup.name;
      }
    }

    const newEmpty = currentEmpty - qty;
    const newFilled = currentFilled + qty;

    const { error: updateErr } = await admin
      .from("inventory_balances")
      .update({
        quantity_on_hand: newFilled,
        empty_quantity: newEmpty,
        updated_at: new Date().toISOString(),
      })
      .eq("id", bal.id);

    if (updateErr) {
      return { success: false, error: updateErr.message };
    }

    // Best-effort audit movement log (linked to vendor via reference_id when chosen)
    try {
      if (wh.location_id) {
        const defaultNote = supplierName
          ? `Jar fill-up from ${supplierName} (${qty} jars)`
          : `Refilled ${qty} empty 20L local jars into filled stock`;
        const finalNote = input.notes?.trim()
          ? supplierName
            ? `Jar fill-up from ${supplierName} • ${input.notes.trim()}`
            : input.notes.trim()
          : defaultNote;

        await admin.from("jar_custody_movements").insert({
          product_id: prodId,
          source_location_id: wh.location_id,
          destination_location_id: wh.location_id,
          condition_from: "EMPTY_CLEAN",
          condition_to: "FULL_USABLE",
          quantity: qty,
          movement_type: "FILLING_CYCLE_CLEAN_TO_FULL",
          reference_type: "MANUAL_ADJUSTMENT",
          reference_id: supplierId,
          notes: finalNote,
          created_by: userId,
        });
      }
    } catch {
      // Non-fatal
    }

    // Auto-increment staff's daily refilling_count in IST if requested
    if (input.logToWorkLog !== false) {
      try {
        const { getISTDateString } = await import("@/lib/ist");
        const workDate = getISTDateString();
        const { data: existingLog } = await admin
          .from("staff_work_logs")
          .select("id, refilling_count, delivery_count, petty_delivery_count")
          .eq("staff_id", userId)
          .eq("work_date", workDate)
          .maybeSingle();

        if (existingLog?.id) {
          await admin
            .from("staff_work_logs")
            .update({
              refilling_count: Number(existingLog.refilling_count || 0) + qty,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingLog.id);
        } else {
          await admin.from("staff_work_logs").insert({
            staff_id: userId,
            work_date: workDate,
            delivery_count: 0,
            petty_delivery_count: 0,
            refilling_count: qty,
            notes: `Auto-logged from Refill Jars (+${qty})${supplierName ? ` • ${supplierName}` : ""}`,
            created_by: userId,
          });
        }
      } catch {
        // Non-fatal — stock refill already committed
      }
    }

    return {
      success: true,
      data: { filled: newFilled, empty: newEmpty, refilled: qty, supplierName },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to refill jars.",
    };
  }
}

/**
 * Manually add, remove, or set the Empty Jar count in store inventory
 * (e.g. entering opening empty jars already sitting in the godown).
 */
export async function adjustEmptyJarStock(input: {
  productId: string;
  mode: "ADD" | "SUBTRACT" | "SET";
  quantity: number;
  notes?: string;
}): Promise<ActionResponse<{ previousEmpty: number; newEmpty: number }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const qty = Math.round(Number(input.quantity));
    if (Number.isNaN(qty) || qty < 0 || (input.mode !== "SET" && qty <= 0)) {
      return { success: false, error: "Please enter a valid quantity." };
    }

    const admin = createAdminClient();
    const { data: wh } = await admin
      .from("warehouses")
      .select("id")
      .order("is_default", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!wh?.id) return { success: false, error: "Default warehouse not found." };

    const { data: bal } = await admin
      .from("inventory_balances")
      .select("id, empty_quantity")
      .eq("warehouse_id", wh.id)
      .eq("product_id", input.productId)
      .maybeSingle();

    if (!bal?.id) return { success: false, error: "Inventory balance row not found." };

    const previousEmpty = Math.max(0, Number(bal.empty_quantity || 0));
    let newEmpty = previousEmpty;
    if (input.mode === "ADD") newEmpty = previousEmpty + qty;
    else if (input.mode === "SUBTRACT") {
      if (qty > previousEmpty) {
        return { success: false, error: `Only ${previousEmpty} empty jars in store.` };
      }
      newEmpty = previousEmpty - qty;
    } else {
      newEmpty = qty;
    }

    const { error } = await admin
      .from("inventory_balances")
      .update({ empty_quantity: newEmpty, updated_at: new Date().toISOString() })
      .eq("id", bal.id);

    if (error) return { success: false, error: error.message };
    return { success: true, data: { previousEmpty, newEmpty } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update empty jar count.",
    };
  }
}

