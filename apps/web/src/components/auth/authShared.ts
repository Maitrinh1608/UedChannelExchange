import { useEffect, type Dispatch, type SetStateAction } from 'react';

export interface EmailJobStatusResult {
  jobId: string;
  status: string;
  statusMessage: string;
  updatedAt: string;
}

export const STUDENT_ID_RE = /^[0-9]{6,20}$/;
export const PHONE_RE = /^[0-9+\s.-]{8,16}$/;
export const OTP_RE = /^\d{6}$/;

export function useCooldownTimer(seconds: number, setSeconds: Dispatch<SetStateAction<number>>) {
  useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = window.setTimeout(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds, setSeconds]);
}

export function useEmailJobStatusPolling(
  active: boolean,
  jobId: string | null,
  jobStatus: string | null,
  fetchStatus: (id: string) => Promise<EmailJobStatusResult>,
  onUpdate: (status: string, message: string | null) => void
) {
  useEffect(() => {
    if (
      !active ||
      !jobId ||
      (jobStatus !== 'queued' &&
        jobStatus !== 'outbox' &&
        jobStatus !== 'processing' &&
        jobStatus !== 'retrying')
    ) {
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetchStatus(jobId);
        if (!cancelled) {
          onUpdate(res.status, res.statusMessage);
        }
      } catch {
        // Bỏ qua lỗi poll tạm thời
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, jobId, jobStatus, fetchStatus, onUpdate]);
}
