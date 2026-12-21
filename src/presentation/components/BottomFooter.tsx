import Slider from "@react-native-community/slider";
import { Ionicons } from "@expo/vector-icons";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { typography } from "@/src/ui/tokens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRef, useState } from "react";
import { useReaderChromeStore } from "@/src/presentation/stores/readerChromeStore";
import { readerNavigationDiagnostic } from "@/src/utils/readerNavigationDiagnostics";

interface Props {
  layoutMode?: "overlay" | "flow";
  progress: number;
  pageNumber: number;
  totalPages: number;
  accent: string;
  secondaryText: string;
  background: string;
  onChange: (progress: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  requestedPage?: number | null;
  operationId?: number;
  controlsVisible?: boolean;
  hideReadingCounts?: boolean;
  /** Ritmo por página e tempo para terminar o livro, só quando há ritmo medido (ver useReadingTimeLeft). */
  timeLeftLabel?: string | null;
}

/** Hex #RRGGBB + alfa; outras notações (nome, rgb) seguem sem transparência em vez de virarem cor inválida. */
const withAlpha = (color: string, alpha: string) => /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : color;

export function BottomFooter({
  layoutMode = "overlay",
  progress,
  pageNumber,
  totalPages,
  accent,
  secondaryText,
  background,
  onChange,
  onPrevious,
  onNext,
  requestedPage,
  operationId = 0,
  controlsVisible = true,
  hideReadingCounts = false,
  timeLeftLabel = null,
}: Props) {
  const insets = useSafeAreaInsets();
  const paddingBottom = Platform.OS === "web" ? 20 : Math.max(insets.bottom, 20);
  const [preview, setPreview] = useState<number | null>(null);
  const dragging = useRef(false);
  const sliderOperation = useRef<number | null>(null);
  const pendingProgress = requestedPage != null && totalPages > 1 ? (requestedPage - 1) / (totalPages - 1) : null;
  const shownProgress = preview ?? pendingProgress ?? progress;
  const previewPage = totalPages > 0 ? Math.round(shownProgress * Math.max(0, totalPages - 1)) + 1 : pageNumber;
  const trace = (origin: "SLIDER_PREVIEW" | "SLIDER_COMMIT", value: number) => readerNavigationDiagnostic(origin, {
    operationId: sliderOperation.current ?? operationId + 1, requestedPage: Math.round(value * Math.max(0, totalPages - 1)) + 1,
    confirmedPage: pageNumber, currentPage: pageNumber, targetPage: requestedPage ?? pageNumber,
    totalPages, sliderDragging: dragging.current, controlsVisible,
  });

  return (
    <View onLayout={event => useReaderChromeStore.setState({ footer: event.nativeEvent.layout.height })} style={[layoutMode === "flow" ? styles.footerFlow : styles.footer, { backgroundColor: background, paddingBottom, borderTopColor: withAlpha(secondaryText, "33") }]}>
      <View style={styles.sliderRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Página anterior"
          disabled={pageNumber <= 1}
          hitSlop={8}
          onPress={onPrevious}
          style={[styles.navButton, pageNumber <= 1 && styles.disabled]}
        >
          <Ionicons name="chevron-back" size={22} color={accent} />
        </Pressable>
        <Slider
          accessibilityLabel="Progresso da leitura"
          style={styles.slider}
          value={shownProgress}
          minimumValue={0}
          maximumValue={1}
          step={totalPages > 1 ? 1 / (totalPages - 1) : 1}
          onSlidingStart={(value) => { sliderOperation.current = operationId + 1; dragging.current = true; setPreview(value); trace("SLIDER_PREVIEW", value); }}
          onValueChange={(value) => { dragging.current = true; setPreview(value); trace("SLIDER_PREVIEW", value); }}
          onSlidingComplete={(value) => {
            dragging.current = false;
            setPreview(null);
            trace("SLIDER_COMMIT", value);
            onChange(value);
            sliderOperation.current = null;
          }}
          minimumTrackTintColor={accent}
          maximumTrackTintColor={`${secondaryText}55`}
          thumbTintColor={accent}
          disabled={totalPages < 1}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Próxima página"
          disabled={totalPages < 1 || pageNumber >= totalPages}
          hitSlop={8}
          onPress={onNext}
          style={[styles.navButton, (totalPages < 1 || pageNumber >= totalPages) && styles.disabled]}
        >
          <Ionicons name="chevron-forward" size={22} color={accent} />
        </Pressable>
      </View>
      <View
        accessibilityElementsHidden={hideReadingCounts}
        importantForAccessibility={hideReadingCounts ? "no-hide-descendants" : "auto"}
        aria-hidden={hideReadingCounts}
        style={[styles.meta, hideReadingCounts && { opacity: 0 }]}
      >
        {/* O ritmo (por página e no livro) pode quebrar linha em telas estreitas; "Página X de Y" fica sempre inteira à direita. */}
        <Text style={[styles.label, styles.progressLabel, { color: secondaryText }]}>
          {Math.round(shownProgress * 100)}% lido{timeLeftLabel && preview === null && requestedPage == null ? ` · ${timeLeftLabel}` : ""}
        </Text>
        <Text style={[styles.label, styles.pageLabel, { color: secondaryText }]}>
          {totalPages > 0 ? `${preview !== null ? "Prévia" : requestedPage != null ? "Destino" : "Página"} ${previewPage} de ${totalPages}` : "Calculando páginas..."}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Linha fina em vez de sombra (moldura editorial); geometria e posição inalteradas.
  footer: {
    position: "absolute",
    zIndex: 10,
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerFlow: {
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  navButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  slider: {
    flex: 1,
    height: 38,
  },
  disabled: {
    opacity: 0.35,
  },
  meta: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 50,
    paddingTop: 0,
  },
  label: {
    ...typography.caption,
    fontWeight: "500",
  },
  progressLabel: { flexShrink: 1 },
  pageLabel: { flexShrink: 0, textAlign: "right" },
});
