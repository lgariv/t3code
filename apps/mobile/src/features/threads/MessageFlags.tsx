import { createContext, useContext } from "react";
import { useGT } from "gt-react-native";
import { Pressable, type ColorValue } from "react-native";
import type { TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { MessageFlag } from "@t3tools/contracts/orchestrationV2";
import { SymbolView } from "../../components/ui/AppSymbol";

export const FlagContext = createContext<{
  flags: readonly MessageFlag[];
  toggle: ((itemId: TurnItemId, flagged: boolean) => void) | null;
} | null>(null);

export function FlagButton({
  itemId,
  tintColor,
}: {
  itemId: TurnItemId | undefined;
  tintColor?: ColorValue;
}) {
  const ctx = useContext(FlagContext);
  const gt = useGT();
  if (!ctx || !itemId) return null;
  const flagged = ctx.flags.some((flag) => flag.itemId === itemId);
  if (!ctx.toggle && !flagged) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={flagged ? gt`Remove flag` : gt`Flag message`}
      disabled={!ctx.toggle}
      className="size-8 items-center justify-center"
      onPress={() => ctx.toggle?.(itemId, !flagged)}
    >
      <SymbolView
        name={flagged ? "flag.fill" : "flag"}
        size={14}
        tintColor={flagged ? "#d97706" : tintColor}
      />
    </Pressable>
  );
}
