// Figura do PDF com partes cobertas (15/12/2026, Estudo 2.0 ideia L3): a mesma imagem no estudo (partes cobertas ou reveladas)
// e no editor (partes translúcidas, para ver onde ficou cada uma). As cores não seguem o tema: a figura é sempre uma página clara.
import { useState } from "react";
import { Image, Text, View, useWindowDimensions } from "react-native";
import type { FlashcardFigure, FlashcardOcclusion } from "@/src/domain/types/flashcards";
import { FIGURE_BADGE, figureBadgePositions } from "@/src/domain/study/figureOcclusion";

export type FigureMode = "cover" | "reveal" | "edit";
const COVER = "#2E4A62", REVEAL = "#D99A00";

/** Partes por cima da imagem. `width`/`height`: tamanho mostrado, em pixels. */
export function FigureAreas({ areas, width, height, mode, draft }: { areas: readonly FlashcardOcclusion[]; width: number; height: number; mode: FigureMode; draft?: FlashcardOcclusion | null }) {
  const box = (area: FlashcardOcclusion) => ({ position: "absolute" as const, left: area.x * width, top: area.y * height, width: area.width * width, height: area.height * height });
  // Na frente, o número fica no meio da parte coberta. No verso e no editor, fica fora da parte: dentro, escondia o começo da
  // resposta ("Condensação" aparecia como "1 ndensação", 17/12/2026).
  const badges = mode === "cover" ? [] : figureBadgePositions(areas, width, height);
  return <>
    {areas.map((area, index) => {
      const shown = box(area), label = shown.width >= 18 && shown.height >= 18;
      if (mode === "reveal") return <View key={index} style={[shown, { borderWidth: 3, borderColor: REVEAL, borderRadius: 4 }]} />;
      if (mode === "edit") return <View key={index} style={[shown, { backgroundColor: "rgba(46,74,98,0.6)", borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 4 }]} />;
      return <View key={index} style={[shown, { backgroundColor: COVER, borderWidth: 1, borderColor: "#FFFFFF", borderRadius: 4, alignItems: "center", justifyContent: "center" }]}>
        {label ? <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "700" }}>{index + 1}</Text> : null}
      </View>;
    })}
    {badges.map((badge, index) => (
      <View key={`badge-${index}`} style={{ position: "absolute", left: badge.left, top: badge.top, width: FIGURE_BADGE.width, height: FIGURE_BADGE.height, borderRadius: 4, backgroundColor: mode === "reveal" ? REVEAL : COVER, alignItems: "center", justifyContent: "center" }}>
        {/* O número acompanha o desenho da figura, que também não cresce com o texto do aparelho. */}
        <Text allowFontScaling={false} style={{ color: mode === "reveal" ? "#1B1B1B" : "#FFFFFF", fontSize: 12, fontWeight: "700" }}>{index + 1}</Text>
      </View>
    ))}
    {draft ? <View style={[box(draft), { borderWidth: 2, borderStyle: "dashed", borderColor: COVER, backgroundColor: "rgba(46,74,98,0.25)" }]} /> : null}
  </>;
}

/** Figura que se ajusta à largura disponível, sem passar de `maxHeight` (padrão: 60% da altura da janela). */
export function FigureView({ uri, figure, mode, maxHeight }: { uri: string | null | undefined; figure: FlashcardFigure | null | undefined; mode: Exclude<FigureMode, "edit">; maxHeight?: number }) {
  const [width, setWidth] = useState(0);
  const window = useWindowDimensions();
  if (!uri || !figure) return <Text style={{ color: "#6B6B6B", fontSize: 14 }}>A imagem desta figura não está neste aparelho.</Text>;
  const limit = maxHeight ?? window.height * 0.6, ratio = figure.height / figure.width;
  const shown = width ? Math.min(width, limit / ratio) : 0;
  const count = figure.areas.length;
  const label = mode === "cover"
    ? `Figura${figure.page ? ` da página ${figure.page}` : ""} com ${count === 1 ? "uma parte coberta" : `${count} partes cobertas`}`
    : `Figura${figure.page ? ` da página ${figure.page}` : ""} com ${count === 1 ? "a parte revelada" : "as partes reveladas"}`;
  return (
    <View onLayout={event => setWidth(Math.max(0, Math.floor(event.nativeEvent.layout.width)))} style={{ width: "100%", alignItems: "center" }}>
      {shown ? (
        <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: shown, height: shown * ratio, backgroundColor: "#FFFFFF", borderRadius: 8, overflow: "hidden" }}>
          <Image source={{ uri }} style={{ width: shown, height: shown * ratio }} resizeMode="stretch" />
          <FigureAreas areas={figure.areas} width={shown} height={shown * ratio} mode={mode} />
        </View>
      ) : null}
    </View>
  );
}
