import { AnimatePresence, motion } from 'motion/react'

interface AppToastProps {
  toast: string | null
}

export function AppToast({ toast }: AppToastProps) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          className="fixed bottom-12 right-5 z-50 rounded-xl bg-slate-900/90 text-white px-4 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md"
        >
          {toast}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
