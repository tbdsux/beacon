import { LayoutThreeColumnIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Lets the user pick which optional table columns are shown. */
export function ColumnsMenu({
  columns,
  hidden,
  onHiddenChange,
}: {
  columns: { id: string; label: string }[];
  hidden: ReadonlySet<string>;
  onHiddenChange: (hidden: Set<string>) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <HugeiconsIcon
          strokeWidth={2}
          icon={LayoutThreeColumnIcon}
          className="size-4"
        />{" "}
        Columns
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {columns.map((c) => (
          <DropdownMenuCheckboxItem
            key={c.id}
            checked={!hidden.has(c.id)}
            onCheckedChange={(checked) => {
              const next = new Set(hidden);

              if (checked) {
                next.delete(c.id);
              } else {
                next.add(c.id);
              }

              onHiddenChange(next);
            }}
          >
            {c.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
