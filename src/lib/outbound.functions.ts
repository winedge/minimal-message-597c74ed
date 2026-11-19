import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(ctx: any) {
  const { data: isAdmin } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Forbidden");
}

export const upsertOutboundDid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid().optional(),
        phone_number: z
          .string()
          .trim()
          .regex(/^\+?[1-9]\d{6,15}$/, "Use E.164 e.g. +14155551234"),
        label: z.string().trim().max(64).optional().nullable(),
        is_default: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.is_default) {
      await supabaseAdmin.from("outbound_dids").update({ is_default: false }).neq("id", data.id ?? "00000000-0000-0000-0000-000000000000");
    }
    const row = {
      phone_number: data.phone_number.startsWith("+") ? data.phone_number : `+${data.phone_number}`,
      label: data.label ?? null,
      is_default: data.is_default ?? false,
    };
    if (data.id) {
      const { error } = await supabaseAdmin.from("outbound_dids").update(row).eq("id", data.id);
      if (error) throw new Error(error.message);
      return { id: data.id };
    }
    const { data: ins, error } = await supabaseAdmin
      .from("outbound_dids")
      .insert(row)
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return { id: ins.id };
  });

export const deleteOutboundDid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("outbound_dids").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setOutboundDidAgents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ didId: z.string().uuid(), userIds: z.array(z.string().uuid()).max(500) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const userIds = [...new Set(data.userIds)];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: did, error: didError } = await supabaseAdmin
      .from("outbound_dids")
      .select("id")
      .eq("id", data.didId)
      .maybeSingle();
    if (didError) throw new Error(didError.message);
    if (!did) throw new Error("Outbound caller ID not found");

    if (userIds.length > 0) {
      const { data: agents, error: agentsError } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "agent")
        .in("user_id", userIds);
      if (agentsError) throw new Error(agentsError.message);
      if ((agents ?? []).length !== userIds.length) {
        throw new Error("Only active agent accounts can be assigned caller IDs");
      }
    }

    const { data: current, error: currentError } = await supabaseAdmin
      .from("outbound_did_agents")
      .select("user_id")
      .eq("did_id", data.didId);
    if (currentError) throw new Error(currentError.message);
    const currentIds = (current ?? []).map((row: { user_id: string }) => row.user_id);
    const wanted = new Set(userIds);
    const desired = new Set(currentIds);
    const removeIds = currentIds.filter((id) => !wanted.has(id));
    const addIds = userIds.filter((id) => !desired.has(id));

    if (removeIds.length > 0) {
      const { error } = await supabaseAdmin
        .from("outbound_did_agents")
        .delete()
        .eq("did_id", data.didId)
        .in("user_id", removeIds);
      if (error) throw new Error(error.message);
    }
    if (addIds.length > 0) {
      const { error } = await supabaseAdmin.from("outbound_did_agents").insert(
        addIds.map((user_id) => ({ did_id: data.didId, user_id })),
      );
      if (error) throw new Error(error.message);
    }
    return { assigned: userIds.length };
  });
