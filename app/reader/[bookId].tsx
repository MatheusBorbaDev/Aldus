import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { ReaderSyncStatus } from "@/src/presentation/components/reader/ReaderSyncStatus";
import { ReaderScreen } from "@/src/presentation/screens/ReaderScreen";
import { AuthGuard } from "@/src/presentation/components/AuthGuard";

export default function ReaderRoute() {
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  // Só a escolha de ir para a posição de outro aparelho reabre o livro, pelo mesmo caminho de sempre.
  const [opening, setOpening] = useState(0);
  return (
    <AuthGuard>
      <View style={{ flex: 1 }}>
        <ReaderScreen key={opening} bookId={bookId ?? ""} />
        {bookId ? <ReaderSyncStatus key={bookId} bookId={bookId} onReload={() => setOpening(value => value + 1)} /> : null}
      </View>
    </AuthGuard>
  );
}
