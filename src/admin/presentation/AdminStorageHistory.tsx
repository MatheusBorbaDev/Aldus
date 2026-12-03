import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { bytes, Label, Muted } from './components';
import { adminRepository } from '../data/AdminRepository';
import { StorageHistory, storageGrowth } from '../domain/storageHistory';
import { useAppTheme } from '@/src/presentation/contexts/AppThemeContext';
import { dayLabel, numberLabel } from '@/src/presentation/i18n/ptBR';

/**
 * Histórico do armazenamento (03/12/2026). Mostra só os dias medidos (um retrato por dia em que o painel foi consultado); o começo e os
 * dias sem consulta ficam ditos, nunca preenchidos. Abrir esta parte do painel grava o retrato de hoje.
 */
export function AdminStorageHistory({ reload = 0 }: { reload?: number }) {
  const { palette } = useAppTheme();
  const [history, setHistory] = useState<StorageHistory | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    adminRepository.storageHistory(controller.signal).then(setHistory).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [reload]);
  if (failed) return <Muted>Histórico do armazenamento indisponível agora. Tente atualizar os dados.</Muted>;
  if (!history) return <Muted>Carregando o histórico do armazenamento…</Muted>;
  const growth = storageGrowth(history), recent = history.days.slice(-30);
  const top = Math.max(1, ...recent.map(day => day.storageBytes ?? 0));
  return <View style={{ gap: 8 }}>
   <Label>Histórico do armazenamento</Label>
   <Muted>{history.firstDay ? `Medido desde ${dayLabel(history.firstDay)}: um retrato por dia em que o painel foi aberto. Dias sem consulta ficam sem medida, e nada antes disso foi estimado.` : 'Ainda sem dias medidos.'}</Muted>
   {growth ? <Muted>{`De ${dayLabel(growth.from)} a ${dayLabel(growth.to)}: ${growth.bytes >= 0 ? 'cresceu' : 'diminuiu'} ${bytes(Math.abs(growth.bytes), true)}.`}</Muted> : null}
   {recent.map(day => (
    <View key={day.day} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 24 }} accessible
     accessibilityLabel={`${dayLabel(day.day)}: ${day.storageBytes === null ? 'tamanho em verificação' : bytes(day.storageBytes, true)}, ${numberLabel(day.books)} livros`}>
     <Muted>{dayLabel(day.day)}</Muted>
     <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: palette.surfaceSecondary, overflow: 'hidden' }}>
      {day.storageBytes !== null ? <View style={{ width: `${Math.max(2, Math.round(day.storageBytes / top * 100))}%`, height: 8, backgroundColor: palette.accent }} /> : null}
     </View>
     <Muted>{day.storageBytes === null ? 'em verificação' : bytes(day.storageBytes, true)}</Muted>
    </View>
   ))}
  </View>;
}
