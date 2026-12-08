'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { useRouter } from 'next/navigation'

export default function MyEnrollmentsPage() {
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<any>(null)
  const [items, setItems] = useState<any[]>([])
  const [deadline, setDeadline] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const supabase = createClient()
  const router = useRouter()

  const load = async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }

    const [{ data: prof }, { data: list }, { data: settings }] = await Promise.all([
      supabase.from('profiles').select('full_name, grade, class_number, student_number').eq('id', user.id).single(),
      supabase.rpc('my_enrollments'),
      supabase.from('app_settings').select('cancel_deadline').eq('id', 1).single(),
    ])

    setProfile(prof)
    setItems(list || [])
    setDeadline(settings?.cancel_deadline ?? null)
    setLoading(false)
  }

  useEffect(() => {
    load()
  }, [])

  const isPastDeadline = deadline ? new Date() > new Date(deadline) : false

  const formatDeadline = (iso: string) => {
    const d = new Date(iso)
    const days = ['일', '월', '화', '수', '목', '금', '토']
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일(${days[d.getDay()]}) ${hh}:${mm}`
  }

  const handleCancel = async (item: any) => {
    if (!confirm(`[${item.title}] 신청을 취소할까요?\n취소하면 자리가 다음 대기자에게 넘어가며 되돌릴 수 없습니다.`)) return

    setBusyId(item.id)
    const { data, error }: any = await supabase.rpc('cancel_enrollment', { p_enrollment_id: item.id })
    setBusyId(null)

    if (error) {
      alert('취소 중 오류: ' + error.message)
    } else {
      alert(data.message)
    }
    load()
  }

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
  )

  return (
    <div className="max-w-3xl mx-auto p-6 min-h-screen">
      <header className="mb-10 text-center pt-8">
        <h1 className="text-4xl font-black text-gray-900 mb-3 tracking-tight">📋 내 신청 내역</h1>
        {profile?.grade && (
          <p className="text-gray-500 text-lg font-medium">
            {profile.grade}학년 {profile.class_number}반 {profile.student_number}번 {profile.full_name}
          </p>
        )}
      </header>

      {items.length === 0 ? (
        <div className="bg-white rounded-[2rem] shadow-xl shadow-gray-100/50 border border-gray-100 p-10 text-center">
          <p className="text-gray-500 font-medium mb-6">아직 신청한 강좌가 없습니다.</p>
          <Button onClick={() => router.push('/')} className="px-6 py-5 rounded-2xl font-bold">
            강좌 보러 가기
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div key={item.id} className="bg-white rounded-[2rem] shadow-xl shadow-gray-100/50 border border-gray-100 p-6 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-3 mb-2">
                  <h2 className="text-xl font-bold text-gray-800">{item.title}</h2>
                  {item.status === 'approved' ? (
                    <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-bold">승인됨</span>
                  ) : (
                    <span className="bg-orange-100 text-orange-700 px-3 py-1 rounded-full text-xs font-bold">대기 {item.waiting_no}번</span>
                  )}
                </div>
                <p className="text-sm text-gray-500">{item.instructor}</p>
                <p className="text-sm text-gray-500">{item.schedule}</p>
              </div>
              {!isPastDeadline && (
                <Button
                  variant="outline"
                  onClick={() => handleCancel(item)}
                  disabled={busyId === item.id}
                  className="shrink-0 rounded-2xl font-bold text-red-600 border-red-200 hover:bg-red-50"
                >
                  {busyId === item.id ? '취소 중…' : '신청 취소'}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-10 bg-amber-50 border-2 border-amber-200 rounded-[2rem] p-6 text-amber-900 font-bold text-sm leading-relaxed space-y-2">
        {deadline && (
          <p>
            ✔️ 사이트에서 취소는 신청 기간({formatDeadline(deadline)}까지)에만 할 수 있어요.
            {isPastDeadline && ' 지금은 신청 기간이 끝났습니다.'}
          </p>
        )}
        <p>✔️ 승인된 강좌를 취소하면 그 자리는 대기 1번 학생에게 자동으로 넘어가요.</p>
        <p>✔️ 신청 기간 이후에 취소를 원하는 경우 엄인우 선생님에게 구글챗으로 문의하세요.</p>
      </div>
    </div>
  )
}
