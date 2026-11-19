import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useRole } from "@/hooks/use-role";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listTelnyxNumbers } from "@/lib/telnyx.functions";
import { listTwilioNumbers, syncTwilioWebhooks, syncTwilioTwimlApp, searchTwilioAvailableNumbers, buyTwilioNumber } from "@/lib/twilio.functions";
import { upsertOutboundDid, deleteOutboundDid, setOutboundDidAgents } from "@/lib/outbound.functions";
import { listAgents } from "@/lib/admin.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/outbound")({
  head: () => ({ meta: [{ title: "Admin — Outbound DIDs" }] }),
  component: OutboundPage,
});

type DID = { id: string; phone_number: string; label: string | null; is_default: boolean };
type Agent = { id: string; full_name: string; email: string | null; role: string | null };

function OutboundPage() {
  const { role } = useRole();
  const qc = useQueryClient();
  const upsert = useServerFn(upsertOutboundDid);
  const remove = useServerFn(deleteOutboundDid);
  const assignAgents = useServerFn(setOutboundDidAgents);
  const fetchAgents = useServerFn(listAgents);
  const fetchTelnyx = useServerFn(listTelnyxNumbers);
  const fetchTwilio = useServerFn(listTwilioNumbers);
  const syncHooks = useServerFn(syncTwilioWebhooks);
  const syncApp = useServerFn(syncTwilioTwimlApp);

  const searchFn = useServerFn(searchTwilioAvailableNumbers);
  const buyFn = useServerFn(buyTwilioNumber);
  const [bCountry, setBCountry] = useState("US");
  const [bType, setBType] = useState<"Local" | "TollFree">("Local");
  const [bArea, setBArea] = useState("");
  const [bContains, setBContains] = useState("");
  const [results, setResults] = useState<{ phone_number: string; friendly_name: string; locality: string | null; region: string | null }[] | null>(null);

  const search = useMutation({
    mutationFn: () => searchFn({ data: { country: bCountry, type: bType, areaCode: bArea, contains: bContains } }),
    onSuccess: (r) => {
      setResults(r);
      if (r.length === 0) toast.info("No numbers found. Try a different area code.");
    },
    onError: (e: any) => toast.error(e.message ?? "Search failed"),
  });

  const buy = useMutation({
    mutationFn: (n: string) => buyFn({ data: { phone_number: n } }),
    onSuccess: (r) => {
      toast.success(`Purchased ${r.phone_number}${r.webhooksConfigured ? "" : " (webhooks not set — use Sync webhooks)"}`);
      setResults((cur) => (cur ?? []).filter((x) => x.phone_number !== r.phone_number));
      qc.invalidateQueries({ queryKey: ["outbound_dids"] });
      qc.invalidateQueries({ queryKey: ["twilio-numbers"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Purchase failed"),
  });

  const [selected, setSelected] = useState("");
  const [label, setLabel] = useState("");
  const [source, setSource] = useState<"telnyx" | "twilio">("twilio");

  const dids = useQuery({
    queryKey: ["outbound_dids"],
    queryFn: async () => {
      const { data, error } = await supabase.from("outbound_dids").select("*").order("phone_number");
      if (error) throw error;
      return (data ?? []) as DID[];
    },
  });

  const agents = useQuery({
    queryKey: ["outbound-did-agents"],
    queryFn: async () => {
      const rows = await fetchAgents();
      return (rows ?? []).filter((agent: Agent) => agent.role === "agent") as Agent[];
    },
    enabled: role === "admin",
  });

  const assignments = useQuery({
    queryKey: ["outbound-did-assignments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("outbound_did_agents").select("did_id, user_id");
      if (error) throw error;
      return data ?? [];
    },
    enabled: role === "admin",
  });

  const assign = useMutation({
    mutationFn: ({ didId, userIds }: { didId: string; userIds: string[] }) =>
      assignAgents({ data: { didId, userIds } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["outbound-did-assignments"] });
      toast.success("Allowed agents updated");
    },
    onError: (e: any) => toast.error(e.message ?? "Could not update allowed agents"),
  });

  const telnyx = useQuery({
    queryKey: ["telnyx-numbers"],
    queryFn: () => fetchTelnyx(),
    enabled: role === "admin" && source === "telnyx",
    retry: false,
  });

  const twilio = useQuery({
    queryKey: ["twilio-numbers"],
    queryFn: () => fetchTwilio(),
    enabled: role === "admin" && source === "twilio",
    retry: false,
  });

  const providerQuery = source === "twilio" ? twilio : telnyx;

  const available = useMemo(() => {
    const owned = new Set((dids.data ?? []).map((d) => d.phone_number));
    return (providerQuery.data ?? []).filter((n: any) => !owned.has(n.phone_number));
  }, [providerQuery.data, dids.data]);

  const add = useMutation({
    mutationFn: async () =>
      upsert({ data: { phone_number: selected, label: label || null } }),
    onSuccess: () => {
      setSelected(""); setLabel("");
      qc.invalidateQueries({ queryKey: ["outbound_dids"] });
      toast.success("DID added");
    },
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });

  const setDefault = useMutation({
    mutationFn: async (d: DID) =>
      upsert({ data: { id: d.id, phone_number: d.phone_number, label: d.label, is_default: true } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["outbound_dids"] }),
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });

  const del = useMutation({
    mutationFn: async (id: string) => remove({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["outbound_dids"] }),
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });

  const syncWebhooks = useMutation({
    mutationFn: async () => syncHooks({ data: {} }),
    onSuccess: (r: any) => {
      const failed = r?.failed?.length ?? 0;
      if (failed > 0) {
        toast.warning(`Updated ${r.updated} number(s); ${failed} failed`);
      } else {
        toast.success(`Synced webhooks on ${r.updated} Twilio number(s)`);
      }
      twilio.refetch();
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to sync webhooks"),
  });

  const syncTwiml = useMutation({
    mutationFn: async () => syncApp(),
    onSuccess: (r: any) =>
      toast.success(`TwiML App "${r.friendly_name ?? r.app_sid}" pointed at ${r.voice_url}`),
    onError: (e: any) => toast.error(e.message ?? "Failed to sync TwiML App"),
  });

  if (role !== "admin") return <div>Admin only.</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Outbound Caller IDs</h1>
        <p className="text-sm text-muted-foreground">
          Numbers agents can present as Caller ID on outbound calls. Sync from Twilio or Telnyx.
        </p>
      </div>

      <div className="rounded border p-4 space-y-3">
        <h2 className="font-medium">Add DID</h2>
        <div className="flex items-center gap-2">
          <Label className="text-xs">Source:</Label>
          <div className="inline-flex rounded border overflow-hidden">
            <button
              type="button"
              className={`px-3 py-1 text-xs ${source === "twilio" ? "bg-primary text-primary-foreground" : "bg-background"}`}
              onClick={() => { setSource("twilio"); setSelected(""); }}
            >
              Twilio
            </button>
            <button
              type="button"
              className={`px-3 py-1 text-xs ${source === "telnyx" ? "bg-primary text-primary-foreground" : "bg-background"}`}
              onClick={() => { setSource("telnyx"); setSelected(""); }}
            >
              Telnyx
            </button>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => providerQuery.refetch()}
            disabled={providerQuery.isFetching}
          >
            {providerQuery.isFetching ? "Syncing…" : "Sync numbers"}
          </Button>
          {source === "twilio" && (
            <>
              <Button
                size="sm"
                onClick={() => syncWebhooks.mutate()}
                disabled={syncWebhooks.isPending}
                title="Set VoiceUrl + StatusCallback on every Twilio number to this app's inbound webhooks"
              >
                {syncWebhooks.isPending ? "Configuring…" : "Sync webhooks to Twilio"}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => syncTwiml.mutate()}
                disabled={syncTwiml.isPending}
                title="Point the TwiML App (used by agent softphones for outbound) at this app's /twilio-voice endpoint"
              >
                {syncTwiml.isPending ? "Configuring…" : "Sync TwiML App"}
              </Button>
            </>
          )}
        </div>
        <div className="grid gap-3 md:grid-cols-[2fr_2fr_auto]">
          <div>
            <Label>{source === "twilio" ? "Twilio number" : "Telnyx number"}</Label>
            <select
              className="w-full rounded border bg-background px-2 py-2 text-sm"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">
                {providerQuery.isLoading
                  ? "Loading…"
                  : providerQuery.error
                    ? `${source === "twilio" ? "Twilio" : "Telnyx"} unavailable — type below`
                    : "Choose number"}
              </option>
              {available.map((n: any) => (
                <option key={n.phone_number} value={n.phone_number}>
                  {n.phone_number} {n.tag ? `— ${n.tag}` : ""}
                </option>
              ))}
            </select>
            <Input
              className="mt-2"
              placeholder="or enter manually (+14155551234)"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            />
          </div>
          <div>
            <Label>Label (optional)</Label>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Sales line" />
          </div>
          <div className="flex items-end">
            <Button onClick={() => add.mutate()} disabled={!selected || add.isPending}>
              {add.isPending ? "Saving…" : "Add"}
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded border p-4 space-y-3">
        <h2 className="font-medium">Buy a new number (Twilio)</h2>
        <p className="text-xs text-muted-foreground">
          Search available numbers and purchase one. Twilio charges your account monthly for each number.
        </p>
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <div>
            <Label>Country</Label>
            <Input value={bCountry} maxLength={2} onChange={(e) => setBCountry(e.target.value.toUpperCase())} placeholder="US" />
          </div>
          <div>
            <Label>Type</Label>
            <select className="w-full rounded border bg-background px-2 py-2 text-sm" value={bType} onChange={(e) => setBType(e.target.value as any)}>
              <option value="Local">Local</option>
              <option value="TollFree">Toll-free</option>
            </select>
          </div>
          <div>
            <Label>Area code</Label>
            <Input value={bArea} maxLength={3} inputMode="numeric" onChange={(e) => setBArea(e.target.value.replace(/\D/g, ""))} placeholder="415" />
          </div>
          <div>
            <Label>Contains digits</Label>
            <Input value={bContains} maxLength={10} onChange={(e) => setBContains(e.target.value.replace(/[^0-9*]/g, ""))} placeholder="777" />
          </div>
          <div className="flex items-end">
            <Button onClick={() => search.mutate()} disabled={bCountry.length !== 2 || search.isPending}>
              {search.isPending ? "Searching…" : "Search"}
            </Button>
          </div>
        </div>
        {results && results.length > 0 && (
          <ul className="divide-y rounded border">
            {results.map((n) => (
              <li key={n.phone_number} className="flex items-center justify-between gap-2 p-2 text-sm">
                <div>
                  <span className="font-mono">{n.phone_number}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    {[n.locality, n.region].filter(Boolean).join(", ")}
                  </span>
                </div>
                <Button
                  size="sm"
                  disabled={buy.isPending}
                  onClick={() => {
                    if (window.confirm(`Buy ${n.phone_number}? Twilio will charge your account for this number.`)) buy.mutate(n.phone_number);
                  }}
                >
                  {buy.isPending && buy.variables === n.phone_number ? "Buying…" : "Buy"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded border">
        <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-2">Number</th>
              <th className="p-2">Label</th>
              <th className="p-2">Default</th>
              <th className="p-2">Allowed agents</th>
              <th className="p-2"></th>
            </tr>
          </thead>
          <tbody>
            {(dids.data ?? []).map((d) => (
              <tr key={d.id} className="border-t">
                <td className="p-2 font-mono">{d.phone_number}</td>
                <td className="p-2">{d.label ?? "—"}</td>
                <td className="p-2">
                  {d.is_default ? (
                    <span className="rounded bg-primary/10 px-2 py-0.5 text-xs">DEFAULT</span>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setDefault.mutate(d)}>
                      Make default
                    </Button>
                  )}
                </td>
                <td className="p-2">
                  <div className="flex min-w-[220px] flex-col gap-1.5">
                    {(agents.data ?? []).map((agent) => {
                      const currentIds = (assignments.data ?? [])
                        .filter((assignment: any) => assignment.did_id === d.id)
                        .map((assignment: any) => assignment.user_id as string);
                      const checked = currentIds.includes(agent.id);
                      return (
                        <label key={agent.id} className="flex items-center gap-2 text-xs">
                          <Checkbox
                            checked={checked}
                            disabled={assign.isPending || assignments.isLoading}
                            onCheckedChange={(value) => {
                              const userIds = value
                                ? [...currentIds, agent.id]
                                : currentIds.filter((id) => id !== agent.id);
                              assign.mutate({ didId: d.id, userIds });
                            }}
                          />
                          <span className="truncate">{agent.full_name || agent.email || agent.id.slice(0, 8)}</span>
                        </label>
                      );
                    })}
                    {agents.isLoading && <span className="text-xs text-muted-foreground">Loading agents…</span>}
                    {!agents.isLoading && (agents.data ?? []).length === 0 && (
                      <span className="text-xs text-muted-foreground">No agents available</span>
                    )}
                  </div>
                </td>
                <td className="p-2 text-right">
                  <Button size="sm" variant="ghost" onClick={() => del.mutate(d.id)}>
                    Delete
                  </Button>
                </td>
              </tr>
            ))}
            {(dids.data ?? []).length === 0 && (
              <tr>
                <td colSpan={5} className="p-4 text-center text-muted-foreground">
                  No outbound DIDs yet. Add one above.
                </td>
              </tr>
            )}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}
