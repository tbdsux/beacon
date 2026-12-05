import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { QueryError } from "@/components/query-error";
import { ColumnsMenu } from "@/components/table/columns-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  website: { name: string } | null;
  /** Present in the admin list: the key's owner. */
  user?: { name: string; email: string };
}

const COLUMNS = [
  { id: "owner", label: "Owner" },
  { id: "key", label: "Key" },
  { id: "website", label: "Website" },
  { id: "scopes", label: "Scopes" },
  { id: "lastUsed", label: "Last used" },
  { id: "expires", label: "Expires" },
];

export function ApiKeysTable<K extends ApiKeyRow>({
  keys,
  error,
  onRevoke,
  canRevoke = () => true,
}: {
  /** undefined while loading. */
  keys: K[] | undefined;
  error: unknown;
  onRevoke: (key: K) => Promise<unknown>;
  canRevoke?: (key: K) => boolean;
}) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  if (!keys) {
    return error ? <QueryError error={error} /> : <Skeleton className="h-24" />;
  }

  if (keys.length === 0) {
    return (
      <p className="text-muted-foreground py-10 text-center text-sm">
        No API keys yet.
      </p>
    );
  }

  const showOwner = !!keys[0]?.user;
  const show = (id: string) => !hidden.has(id) && (id !== "owner" || showOwner);

  return (
    <div className="grid gap-3">
      <div className="flex justify-end">
        <ColumnsMenu
          columns={COLUMNS.filter((c) => c.id !== "owner" || showOwner)}
          hidden={hidden}
          onHiddenChange={setHidden}
        />
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            {show("owner") && <TableHead>Owner</TableHead>}
            {show("key") && <TableHead>Key</TableHead>}
            {show("website") && <TableHead>Website</TableHead>}
            {show("scopes") && <TableHead>Scopes</TableHead>}
            {show("lastUsed") && <TableHead>Last used</TableHead>}
            {show("expires") && <TableHead>Expires</TableHead>}
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {keys.map((k) => (
            <TableRow key={k.id}>
              <TableCell className="font-medium">{k.name}</TableCell>
              {show("owner") && (
                <TableCell>
                  <p>{k.user?.name}</p>
                  <p className="text-muted-foreground text-xs">
                    {k.user?.email}
                  </p>
                </TableCell>
              )}
              {show("key") && (
                <TableCell className="font-mono text-xs">
                  {k.keyPrefix}…
                </TableCell>
              )}
              {show("website") && (
                <TableCell>{k.website?.name ?? "All"}</TableCell>
              )}
              {show("scopes") && (
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {k.scopes.map((s) => (
                      <Badge key={s} variant="secondary" className="font-mono">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
              )}
              {show("lastUsed") && (
                <TableCell>
                  {k.lastUsedAt
                    ? new Date(k.lastUsedAt).toLocaleString()
                    : "Never"}
                </TableCell>
              )}
              {show("expires") && (
                <TableCell>
                  {k.expiresAt
                    ? new Date(k.expiresAt).toLocaleDateString()
                    : "Never"}
                </TableCell>
              )}
              <TableCell className="text-right">
                {canRevoke(k) && (
                  <ConfirmDialog
                    trigger={
                      <Button variant="outline" size="sm">
                        Revoke
                      </Button>
                    }
                    title={`Revoke "${k.name}"?`}
                    description={`${k.user ? `Owned by ${k.user.email}. ` : ""}Anything using this key stops working immediately. This cannot be undone.`}
                    action="Revoke key"
                    onConfirm={() => onRevoke(k)}
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
