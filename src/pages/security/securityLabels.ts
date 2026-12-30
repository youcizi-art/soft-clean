import { useMemo } from 'react'
import type { AiAssetKind, ThreatCategory } from '../../types'
import { useI18n } from '../../i18n'
import type { SeverityMeta } from './types'

export function useSecurityLabels() {
  const { t } = useI18n()

  const severityMeta = useMemo(
    (): SeverityMeta => ({
      critical: {
        label: t('security.severityCritical'),
        cls: 'bg-rose-500/15 text-rose-700 border-rose-500/30',
      },
      high: {
        label: t('security.severityHigh'),
        cls: 'bg-orange-500/15 text-orange-700 border-orange-500/30',
      },
      medium: {
        label: t('security.severityMedium'),
        cls: 'bg-amber-500/15 text-amber-700 border-amber-500/30',
      },
      low: {
        label: t('security.severityLow'),
        cls: 'bg-sky-500/15 text-sky-700 border-sky-500/30',
      },
    }),
    [t],
  )

  const categoryLabels = useMemo(
    (): Record<ThreatCategory, string> => ({
      prompt_injection: t('security.catPromptInjection'),
      unicode_steganography: t('security.catUnicodeStego'),
      mcp_supply_chain: t('security.catMcpSupply'),
      credential_exfiltration: t('security.catCredential'),
      ai_worm_persistence: t('security.catAiWorm'),
      malware_signature: t('security.catMalware'),
    }),
    [t],
  )

  const assetKindLabels = useMemo(
    (): Record<AiAssetKind, string> => ({
      agent_config: t('security.assetAgent'),
      mcp_config: t('security.assetMcp'),
      skill_file: t('security.assetSkill'),
      rule_file: t('security.assetRule'),
      hook_or_script: t('security.assetHook'),
    }),
    [t],
  )

  return { severityMeta, categoryLabels, assetKindLabels }
}
