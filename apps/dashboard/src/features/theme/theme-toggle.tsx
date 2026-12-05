import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.toggle("dark");

    try {
      localStorage.setItem("beacon-theme", dark ? "dark" : "light");
    } catch {
      // Storage blocked (private mode, policy): the toggle still applies to this page.
    }
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label="Toggle dark mode"
    >
      <HugeiconsIcon
        strokeWidth={2}
        icon={Sun03Icon}
        className="size-4 dark:hidden"
      />
      <HugeiconsIcon
        strokeWidth={2}
        icon={Moon02Icon}
        className="hidden size-4 dark:block"
      />
    </Button>
  );
}
