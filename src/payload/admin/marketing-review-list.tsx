"use client";

import {
  FieldDescription,
  FieldLabel,
  useConfig,
  useDocumentInfo,
  useField,
  useFormFields,
  useFormModified,
} from "@payloadcms/ui";
import type { RelationshipFieldClientComponent } from "payload";
import { useEffect, useMemo, useState } from "react";
import { formatPrice } from "@/lib/format";

/*
 * "Who will get it": everyone the saved filters match, with their orders and
 * spend, each with a tick box. Unticking someone adds them to the email's
 * `audience.excluded` list, so they're left out when it's sent.
 */

type Row = {
  id: number;
  email: string;
  name: string | null;
  orders: number;
  spend: number;
};

const PAGE = 50;

const idOf = (v: unknown) =>
  typeof v === "number"
    ? v
    : typeof v === "object" && v && "id" in v
      ? Number((v as { id: unknown }).id)
      : typeof v === "object" && v && "value" in v
        ? Number((v as { value: unknown }).value)
        : Number(v);

export const MarketingReviewList: RelationshipFieldClientComponent = ({
  field,
  path,
  readOnly,
}) => {
  const name = path ?? field.name;
  const { value, setValue } = useField<unknown[] | null>({ path: name });
  const { id } = useDocumentInfo();
  const { config } = useConfig();
  const modified = useFormModified();
  const status = useFormFields(([fields]) => fields.status?.value);
  const locked = readOnly || (status !== undefined && status !== "draft");

  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);

  // Load after opening and after each save (the filters are the saved ones).
  useEffect(() => {
    if (!id || modified) return;
    let live = true;
    fetch(`${config.routes.api}/marketing-emails/${id}/audience?list=1`, {
      credentials: "include",
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          matched?: Row[];
          error?: string;
        } | null;
        if (!live) return;
        if (!res.ok || !body?.matched) {
          setError(body?.error ?? "Couldn't load the list.");
          return;
        }
        setError(null);
        setRows(body.matched);
      })
      .catch(() => live && setError("Couldn't load the list."));
    return () => {
      live = false;
    };
  }, [id, modified, config.routes.api]);

  const excluded = useMemo(
    () => new Set((value ?? []).map(idOf).filter(Number.isFinite)),
    [value],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!rows) return [];
    return q
      ? rows.filter(
          (r) =>
            r.email.includes(q) || (r.name ?? "").toLowerCase().includes(q),
        )
      : rows;
  }, [rows, search]);

  const setExcluded = (next: Set<number>) =>
    setValue([...next].sort((a, b) => a - b));

  const toggle = (rowId: number) => {
    const next = new Set(excluded);
    if (next.has(rowId)) next.delete(rowId);
    else next.add(rowId);
    setExcluded(next);
  };

  const tickAll = (tick: boolean) => {
    const next = new Set(excluded);
    for (const r of filtered) {
      if (tick) next.delete(r.id);
      else next.add(r.id);
    }
    setExcluded(next);
  };

  const ticked = rows ? rows.filter((r) => !excluded.has(r.id)).length : 0;

  return (
    <div className="field-type sb-review">
      <FieldLabel label={field.label} path={name} as="span" />
      {typeof field.admin?.description === "string" && (
        <FieldDescription description={field.admin.description} path={name} />
      )}

      {!id ? (
        <p className="sb-review__note">Save to see who matches.</p>
      ) : error ? (
        <p className="sb-review__error">{error}</p>
      ) : !rows ? (
        <p className="sb-review__note">Finding customers…</p>
      ) : rows.length === 0 ? (
        <p className="sb-review__note">
          Nobody matches. Only customers subscribed to marketing emails are
          included.
        </p>
      ) : (
        <>
          <div className="sb-review__bar">
            <strong>
              {ticked} of {rows.length} ticked
            </strong>
            <input
              type="search"
              placeholder="Search name or email"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setShown(PAGE);
              }}
              className="sb-review__search"
            />
            {!locked && (
              <>
                <button
                  type="button"
                  className="sb-review__link"
                  onClick={() => tickAll(true)}
                >
                  Tick all{search ? " shown" : ""}
                </button>
                <button
                  type="button"
                  className="sb-review__link"
                  onClick={() => tickAll(false)}
                >
                  Untick all{search ? " shown" : ""}
                </button>
              </>
            )}
          </div>
          {modified && (
            <p className="sb-review__note">
              Changed the filters? Save to update this list.
            </p>
          )}
          <div className="sb-review__scroll">
            <table className="sb-review__table">
              <thead>
                <tr>
                  <th aria-label="Send" />
                  <th>Customer</th>
                  <th>Orders</th>
                  <th>Spent</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, shown).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Send to ${r.email}`}
                        checked={!excluded.has(r.id)}
                        disabled={locked}
                        onChange={() => toggle(r.id)}
                      />
                    </td>
                    <td>
                      {r.name && <div>{r.name}</div>}
                      <div className="sb-review__email">{r.email}</div>
                    </td>
                    <td>{r.orders}</td>
                    <td>{formatPrice(r.spend)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > shown && (
            <button
              type="button"
              className="sb-review__link"
              onClick={() => setShown((n) => n + PAGE)}
            >
              Show more ({filtered.length - shown} left)
            </button>
          )}
        </>
      )}
    </div>
  );
};
