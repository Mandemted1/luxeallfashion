"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { loadMoreOrders, searchOrders, updateOrderStatus } from "@/app/(app)/orders/actions";
import { BrandTabs } from "@/components/brand-tabs";
import { FacetedFilter } from "@/components/faceted-filter";
import { OrderStatusSelect } from "@/components/order-status-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { brandLabel, type Brand, type BrandFilter } from "@/lib/brands";
import { formatGhs } from "@/lib/currency";
import { orderStatuses, type OrderStatus } from "@/lib/order-status";
import {
  channelLabel,
  formatPlacedAt,
  isAbandoned,
  orderBrandPortionGhs,
  orderBrands,
  orderDisplayNumber,
  orderTotalGhs,
  ORDERS_PAGE_SIZE,
  type AdminOrder,
} from "@/lib/orders";

type PaymentStatus = AdminOrder["paymentStatus"];
const paymentStatuses: PaymentStatus[] = ["PAID", "PENDING", "FAILED", "REFUNDED"];

const paymentBadgeClass: Record<PaymentStatus, string> = {
  PAID: "bg-emerald-50 text-emerald-700",
  PENDING: "bg-amber-50 text-amber-700",
  FAILED: "bg-red-50 text-red-700",
  REFUNDED: "bg-stone-100 text-stone-700",
};

export function OrdersContent({
  orders: initialOrders,
  hasMore: initialHasMore,
  canRecordSale,
}: {
  orders: AdminOrder[];
  hasMore: boolean;
  canRecordSale: boolean;
}) {
  const router = useRouter();
  const [orders, setOrders] = useState(initialOrders);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  // The filters live in the address, so they survive opening an order and coming back.
  const params = useSearchParams();
  const brand = (params.get("brand") ?? "all") as BrandFilter;
  const statusFilter = new Set<string>(params.getAll("status"));
  const paymentFilter = new Set<string>(params.getAll("payment"));
  const search = params.get("q") ?? "";
  const showAbandoned = params.has("unpaid");

  function setParam(key: string, values: string[]) {
    // Read from the address itself, so two changes in a row both stick.
    const next = new URLSearchParams(window.location.search);
    next.delete(key);
    for (const value of values) if (value) next.append(key, value);
    window.history.replaceState(null, "", next.size ? `?${next}` : window.location.pathname);
  }
  const setBrand = (value: BrandFilter) => setParam("brand", [value === "all" ? "" : value]);
  const setStatusFilter = (value: Set<string>) => setParam("status", [...value]);
  const setPaymentFilter = (value: Set<string>) => setParam("payment", [...value]);
  const setSearch = (value: string) => setParam("q", [value]);
  const setShowAbandoned = (value: boolean) => setParam("unpaid", [value ? "1" : ""]);

  useEffect(() => {
    sessionStorage.setItem("list:/orders", params.toString());
  }, [params]);

  const [found, setFound] = useState<{ term: string; orders: AdminOrder[] }>({ term: "", orders: [] });

  // A refresh (after a status change or undo) sends new rows; without this the
  // table would keep showing what it first loaded.
  const [seenOrders, setSeenOrders] = useState(initialOrders);
  if (seenOrders !== initialOrders) {
    setSeenOrders(initialOrders);
    const fresh = new Map(initialOrders.map((order) => [order.id, order]));
    const known = new Set(orders.map((order) => order.id));
    setOrders([
      ...initialOrders.filter((order) => !known.has(order.id)),
      ...orders.map((order) => fresh.get(order.id) ?? order),
    ]);
  }

  async function handleLoadMore() {
    const last = orders[orders.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const next = await loadMoreOrders(last.id);
      setOrders((current) => [...current, ...next]);
      setHasMore(next.length === ORDERS_PAGE_SIZE);
    } finally {
      setLoadingMore(false);
    }
  }

  // Asks the server too, so older orders that aren't loaded can be found. The
  // results are kept apart so "Load older orders" carries on from the right place.
  useEffect(() => {
    const query = search.trim();
    if (query.length < 2) return;
    const timeout = setTimeout(async () => {
      try {
        const results = await searchOrders(query);
        setFound({ term: query.toLowerCase(), orders: results });
      } catch {
        // The loaded orders are still searched.
      }
    }, 350);
    return () => clearTimeout(timeout);
  }, [search, initialOrders]);

  async function handleStatusChange(orderId: string, status: OrderStatus) {
    const result = await updateOrderStatus(orderId, status);
    router.refresh();
    return result;
  }

  const term = search.trim().toLowerCase();

  // Brand/search applied first, then counted per status/payment option, so
  // each facet's counts reflect "how many if I also picked this" rather
  // than collapsing to 0 once another facet is already narrowed down.
  const loaded = new Set(orders.map((order) => order.id));
  const searched =
    term && found.term === term
      ? [...orders, ...found.orders.filter((order) => !loaded.has(order.id))].sort(
          (a, b) => b.placedAt.getTime() - a.placedAt.getTime(),
        )
      : orders;
  // A search shows everything it matches, unpaid ones included.
  const abandonedCount = orders.filter(isAbandoned).length;
  const listed = term || showAbandoned ? searched : searched.filter((order) => !isAbandoned(order));

  const byBrandAndSearch = listed.filter((order) => {
    if (brand !== "all" && !order.items.some((item) => item.brand === brand)) return false;
    if (
      term &&
      !orderDisplayNumber(order).toLowerCase().includes(term) &&
      !order.customerName.toLowerCase().includes(term) &&
      !(/\d{3}/.test(term) && order.customerPhone.replace(/\D/g, "").includes(term.replace(/\D/g, "")))
    ) {
      return false;
    }
    return true;
  });

  const filtered = byBrandAndSearch.filter((order) => {
    if (statusFilter.size > 0 && !statusFilter.has(order.status)) return false;
    if (paymentFilter.size > 0 && !paymentFilter.has(order.paymentStatus)) return false;
    return true;
  });

  const statusOptions = orderStatuses.map((status) => ({
    value: status,
    label: status,
    count: byBrandAndSearch.filter((order) => order.status === status).length,
  }));
  const paymentOptions = paymentStatuses.map((payment) => ({
    value: payment,
    label: payment,
    count: byBrandAndSearch.filter((order) => order.paymentStatus === payment).length,
  }));

  const hasActiveFilters = statusFilter.size > 0 || paymentFilter.size > 0 || term.length > 0;

  function resetFilters() {
    setStatusFilter(new Set());
    setPaymentFilter(new Set());
    setSearch("");
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Orders</h1>
          <p className="mt-1 text-sm text-black/50">
            Track every order, update its status, and see who it&apos;s for.
          </p>
        </div>
        {canRecordSale && (
          <Button asChild>
            <Link href="/orders/new">+ Record a sale</Link>
          </Button>
        )}
        <BrandTabs value={brand} onChange={setBrand} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-black/30" />
          <Input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Order #, name or phone"
            className="pl-8"
          />
        </div>
        <FacetedFilter
          title="Status"
          options={statusOptions}
          selected={statusFilter}
          onChange={setStatusFilter}
        />
        <FacetedFilter
          title="Payment"
          options={paymentOptions}
          selected={paymentFilter}
          onChange={setPaymentFilter}
        />
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Reset
            <X />
          </Button>
        )}
        {abandonedCount > 0 && !term && (
          <Button variant="ghost" size="sm" onClick={() => setShowAbandoned(!showAbandoned)}>
            {showAbandoned ? "Hide" : "Show"} unpaid older than a day ({abandonedCount})
          </Button>
        )}
      </div>

      <div className="mt-6 overflow-x-auto rounded-xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_1px_8px_rgba(0,0,0,0.03)] ring-1 ring-foreground/8">
        <Table className="sm:min-w-[860px]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Order</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="max-sm:hidden">Store</TableHead>
              <TableHead className="max-sm:hidden">Placed</TableHead>
              <TableHead className="max-sm:hidden">Payment</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right max-sm:hidden">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-black/40">
                  No orders match these filters.
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((order) => {
                const brands = orderBrands(order);
                const displayGhs =
                  brand === "all"
                    ? orderTotalGhs(order)
                    : orderBrandPortionGhs(order, brand as Brand);
                return (
                  <TableRow key={order.id} id={`o-${order.orderNumber}`} className="scroll-mt-4">
                    <TableCell>
                      <Link
                        href={`/orders/${order.orderNumber}`}
                        className="font-medium hover:underline"
                      >
                        #{orderDisplayNumber(order)}
                      </Link>
                      {/* Columns hidden on a phone, stacked here instead */}
                      <span className="mt-1 block font-semibold sm:hidden">{formatGhs(displayGhs)}</span>
                      <span className="block text-[10px] font-medium tracking-[0.06em] text-black/50 uppercase sm:hidden">
                        {order.paymentStatus}
                        {order.fulfillmentIssue && <span className="block text-red-700">Needs attention</span>}
                      </span>
                    </TableCell>
                    <TableCell className="max-sm:whitespace-normal">
                      {order.customerName}
                      {order.channel !== "WEBSITE" && (
                        <span className="block text-xs text-black/50">{channelLabel[order.channel]} sale</span>
                      )}
                    </TableCell>
                    <TableCell className="text-black/60 max-sm:hidden">
                      {brands.map(brandLabel).join(" + ")}
                    </TableCell>
                    <TableCell className="text-black/60 max-sm:hidden">
                      {formatPlacedAt(order.placedAt)}
                    </TableCell>
                    <TableCell className="max-sm:hidden">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={`border-transparent text-[10px] font-medium tracking-[0.06em] uppercase ${paymentBadgeClass[order.paymentStatus]}`}
                        >
                          {order.paymentStatus}
                        </Badge>
                        {order.fulfillmentIssue && (
                          <Badge
                            variant="outline"
                            title={order.fulfillmentIssue}
                            className="border-transparent bg-red-50 text-[10px] font-medium tracking-[0.06em] text-red-700 uppercase"
                          >
                            Needs attention
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <OrderStatusSelect
                        orderId={order.id}
                        status={order.status}
                        paid={order.paymentStatus === "PAID"}
                        recordedSale={order.channel !== "WEBSITE"}
                        onConfirm={(next) => handleStatusChange(order.id, next)}
                      />
                    </TableCell>
                    <TableCell className="text-right font-semibold max-sm:hidden">
                      {formatGhs(displayGhs)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {hasMore && (
        <div className="mt-4 flex flex-col items-center gap-1">
          <Button variant="outline" size="sm" onClick={handleLoadMore} disabled={loadingMore}>
            {loadingMore ? "Loading..." : "Load older orders"}
          </Button>
          <p className="text-xs text-black/40">
            Search finds any order. The Status and Payment filters cover loaded orders.
          </p>
        </div>
      )}
    </div>
  );
}
