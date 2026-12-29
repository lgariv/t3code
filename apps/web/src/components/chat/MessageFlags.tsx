import type { TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { MessageFlag } from "@t3tools/contracts/orchestrationV2";
import { createContext, use } from "react";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useGT, useMessages } from "gt-react";
import { FlagIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Menu, MenuTrigger, MenuPopup, MenuItem, MenuGroup, MenuGroupLabel } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const FlagContext = createContext<{
  flags: readonly MessageFlag[];
  toggle: ((itemId: TurnItemId, flagged: boolean) => void) | null;
  jump: (MessageFlag & { navigationId: number }) | null;
} | null>(null);

export function FlagButton({ itemId }: { itemId: TurnItemId | undefined }) {
  const ctx = use(FlagContext);
  const gt = useGT();
  if (!ctx || !itemId) return null;
  const flagged = ctx.flags.some((flag) => flag.itemId === itemId);
  if (!ctx.toggle && !flagged) return null;
  const label = flagged ? gt`Remove flag` : gt`Flag message`;
  return (
    <SharedTooltipTrigger
      label={label}
      render={
        <Button
          type="button"
          size="icon-xs"
          variant="ghost-muted"
          disabled={!ctx.toggle}
          aria-label={label}
          aria-pressed={flagged}
          data-flagged={flagged}
          onClick={() => ctx.toggle?.(itemId, !flagged)}
        />
      }
    >
      <FlagIcon
        className={flagged ? "size-3.5 fill-current text-warning-foreground" : "size-3.5"}
      />
    </SharedTooltipTrigger>
  );
}

export function FlagMenu({
  flags,
  timestampFormat,
  onJump,
}: {
  flags: readonly MessageFlag[];
  timestampFormat: TimestampFormat;
  onJump: (flag: MessageFlag) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  if (!flags.length) return null;
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            variant="ghost-muted"
            size="sm"
            aria-label={gt`Flagged messages`}
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          />
        }
      >
        <FlagIcon className="size-3.5 fill-current text-warning-foreground" />
        {flags.length}
      </MenuTrigger>
      <MenuPopup align="end" className="w-80">
        <MenuGroup>
          <MenuGroupLabel>{gt`Flagged messages`}</MenuGroupLabel>
          {flags.map((flag) => (
            <MenuItem key={flag.itemId} onClick={() => onJump(flag)}>
              <div className="w-full min-w-0 py-0.5">
                <div className="text-xs text-muted-foreground">
                  <span className="float-end ms-3 tabular-nums">
                    {formatDayAwareTimestamp(
                      flag.createdAt,
                      timestampFormat,
                      undefined,
                      undefined,
                      m,
                    )}
                  </span>
                  {flag.type === "user_message"
                    ? gt`You`
                    : flag.type === "assistant_message"
                      ? gt`Assistant`
                      : gt`Activity`}
                </div>
                <div className="line-clamp-2 whitespace-normal break-words">
                  {flag.preview || flag.type.replaceAll("_", " ")}
                </div>
              </div>
            </MenuItem>
          ))}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}
