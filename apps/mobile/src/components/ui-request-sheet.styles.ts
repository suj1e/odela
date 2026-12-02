import { StyleSheet } from 'react-native-unistyles'

export const styles = StyleSheet.create((theme) => ({
  content: {
    paddingHorizontal: theme.spacing.xl,
    paddingBottom: theme.spacing.xxl,
    gap: theme.spacing.md,
  },
  kind: {
    color: theme.colors.textFaint,
    fontSize: theme.typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: {
    color: theme.colors.text,
    fontSize: theme.typography.heading,
    fontWeight: '700',
  },
  message: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.label,
    lineHeight: 20,
  },
  options: {
    gap: theme.spacing.sm,
  },
  option: {
    borderWidth: 1,
    borderRadius: theme.radii.md,
    padding: theme.spacing.md,
    gap: 2,
  },
  optionLabel: {
    color: theme.colors.text,
    fontSize: theme.typography.body,
  },
  optionDesc: {
    color: theme.colors.textMuted,
    fontSize: theme.typography.caption,
  },
  field: {
    gap: theme.spacing.sm,
  },
  fieldLabel: {
    color: theme.colors.text,
    fontSize: theme.typography.label,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.canvas,
    color: theme.colors.text,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    fontSize: theme.typography.body,
  },
  textarea: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  primary: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: theme.colors.brand,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
  },
  primaryText: {
    color: theme.colors.onBrand,
    fontWeight: '700',
    fontSize: theme.typography.body,
  },
  secondary: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    borderRadius: theme.radii.md,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
  },
  secondaryText: {
    color: theme.colors.text,
    fontWeight: '600',
    fontSize: theme.typography.body,
  },
  cancel: {
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
  },
  cancelText: {
    color: theme.colors.danger,
    fontWeight: '600',
    fontSize: theme.typography.label,
  },
  error: {
    color: theme.colors.danger,
    fontSize: theme.typography.label,
  },
  pressed: {
    opacity: 0.75,
  },
}))
