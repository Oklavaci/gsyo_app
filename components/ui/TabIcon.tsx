import React from 'react';
import { View, StyleSheet } from 'react-native';
import { colors } from './theme';
type Name = 'home' | 'club' | 'portfolio' | 'activity' | 'governance';
export function TabIcon({ name, focused }: { name: Name; focused: boolean }) {
  const color = focused ? colors.accent : colors.textTertiary;
  const stroke = { borderColor: color };
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.icon}>
    {name === 'home' ? <><View style={[styles.roof, stroke]} /><View style={[styles.house, stroke]} /></> : null}
    {name === 'club' ? <><View style={[styles.head, stroke, { left: 3 }]} /><View style={[styles.head, stroke, { left: 13 }]} /><View style={[styles.person, stroke, { left: 0 }]} /><View style={[styles.person, stroke, { left: 11 }]} /></> : null}
    {name === 'portfolio' ? [10, 19, 14].map((height, i) => <View key={i} style={{ position: 'absolute', bottom: 1, left: i * 8, height, width: 5, borderRadius: 1, backgroundColor: color }} />) : null}
    {name === 'activity' ? <><View style={[styles.arrow, stroke, { left: 4 }]} /><View style={[styles.arrow, stroke, { left: 15, transform: [{ rotate: '180deg' }] }]} /></> : null}
    {name === 'governance' ? [3, 10, 17].map((top) => <View key={top} style={{ position: 'absolute', top, left: 2, width: 20, height: 2, borderRadius: 1, backgroundColor: color }} />) : null}
  </View>;
}
const styles = StyleSheet.create({
  icon: { width: 24, height: 24 },
  roof: { position: 'absolute', width: 14, height: 14, borderTopWidth: 2, borderLeftWidth: 2, transform: [{ rotate: '45deg' }], left: 5, top: 3 },
  house: { position: 'absolute', width: 16, height: 13, borderWidth: 2, borderTopWidth: 0, left: 4, top: 10, borderRadius: 1 },
  head: { position: 'absolute', top: 2, width: 7, height: 7, borderWidth: 2, borderRadius: 4 },
  person: { position: 'absolute', top: 12, width: 13, height: 10, borderWidth: 2, borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomWidth: 0 },
  arrow: { position: 'absolute', top: 3, width: 6, height: 18, borderTopWidth: 2, borderLeftWidth: 2 },
});
