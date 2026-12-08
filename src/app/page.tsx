'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { useRouter } from 'next/navigation'

export default function HomePage() {
  const [courses, setCourses] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<any>(null)
  const [showModal, setShowModal] = useState(false)
  const [selectedCourse, setSelectedCourse] = useState<any>(null)
  const [enrollStart, setEnrollStart] = useState<string | null>(null)
  const [cancelDeadline, setCancelDeadline] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  // 내가 신청한 강좌: { 강좌id: { status, waiting_no } }
  const [mine, setMine] = useState<Record<string, { id: string; status: string; waiting_no: number | null }>>({})
  
  // 신청 폼 상태
  const [formData, setFormData] = useState({
    privacy_agreed: false,
    grade: '',
    class_number: '',
    student_number: '',
    full_name: '',
    phone_number: '',
    parent_phone_number: ''
  })

  const supabase = createClient()
  const router = useRouter()

  useEffect(() => {
    fetchCourses()
    // 시작 시각이 되면 새로고침하지 않아도 버튼이 열리도록 5초마다 시간 갱신
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])

  // 신청 시작 전인지 (관리자는 시험용으로 언제든 신청 가능)
  const beforeStart = !!enrollStart && now < new Date(enrollStart).getTime() && !isAdmin

  // 학생이 스스로 취소할 수 있는 기간인지 (관리자는 언제든 가능)
  const canCancel = !cancelDeadline || now <= new Date(cancelDeadline).getTime() || isAdmin

  // 카드에서 바로 취소
  const handleCancel = async (course: any) => {
    const my = mine[course.id]
    if (!my) return
    if (!confirm(`[${course.title}] 신청을 취소할까요?\n취소하면 자리가 다음 대기자에게 넘어가며 되돌릴 수 없습니다.`)) return
    const { data, error }: any = await supabase.rpc('cancel_enrollment', { p_enrollment_id: my.id })
    if (error) alert('취소 중 오류: ' + error.message)
    else alert(data.message)
    fetchCourses()
  }

  const formatKoreanTime = (iso: string) => {
    const d = new Date(iso)
    const days = ['일', '월', '화', '수', '목', '금', '토']
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    return `${d.getMonth() + 1}월 ${d.getDate()}일(${days[d.getDay()]}) ${hh}:${mm}`
  }

  const fetchCourses = async () => {
    setLoading(true)

    // 신청 기간 설정과 관리자 여부 불러오기
    const { data: settings } = await supabase
      .from('app_settings')
      .select('enroll_start, cancel_deadline')
      .eq('id', 1)
      .single()
    setEnrollStart(settings?.enroll_start ?? null)
    setCancelDeadline(settings?.cancel_deadline ?? null)

    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      setIsAdmin(me?.role === 'admin')

      const { data: myList } = await supabase.rpc('my_enrollments')
      const map: Record<string, { id: string; status: string; waiting_no: number | null }> = {}
      ;(myList || []).forEach((m: any) => { map[m.course_id] = { id: m.id, status: m.status, waiting_no: m.waiting_no } })
      setMine(map)
    } else {
      setMine({})
    }

    const { data, error } = await supabase
      .from('courses')
      .select('*')
      .order('title', { ascending: true })

    if (error) {
      console.error('Supabase Error Detail:', error)
      setError(error)
    } else {
      const processedData = data?.map(course => ({
        ...course,
        waiting_count: course.waiting_count || 0
      }))
      setCourses(processedData || [])
      setError(null)
    }
    setLoading(false)
  }

  const handleEnrollClick = async (course: any) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }

    // 이미 프로필 정보가 있는지 확인 (선택 사항: 매번 입력받을지, 한 번만 받을지)
    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single()

    setSelectedCourse(course)
    
    // 기존 정보가 있다면 폼에 미리 채워줌
    if (profile) {
      setFormData({
        privacy_agreed: profile.privacy_agreed || false,
        grade: profile.grade?.toString() || '',
        class_number: profile.class_number?.toString() || '',
        student_number: profile.student_number?.toString() || '',
        full_name: profile.full_name || '',
        phone_number: profile.phone_number || '',
        parent_phone_number: profile.parent_phone_number || ''
      })
    }
    
    setShowModal(true)
  }

  const submitEnrollment = async () => {
    if (!formData.privacy_agreed) {
      alert('개인정보 활용에 동의하셔야 신청이 가능합니다.')
      return
    }

    if (!formData.grade || !formData.class_number || !formData.student_number || !formData.full_name || !formData.phone_number || !formData.parent_phone_number) {
      alert('모든 정보를 정확히 입력해 주세요.')
      return
    }

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    // 1. 프로필 정보 업데이트
    const { error: profileError } = await supabase
      .from('profiles')
      .update({
        full_name: formData.full_name,
        grade: parseInt(formData.grade),
        class_number: parseInt(formData.class_number),
        student_number: parseInt(formData.student_number),
        phone_number: formData.phone_number,
        parent_phone_number: formData.parent_phone_number,
        privacy_agreed: true
      })
      .eq('id', user.id)

    if (profileError) {
      alert('프로필 저장 중 오류: ' + profileError.message)
      return
    }

    // 2. 수강 신청 RPC 호출
    const { data, error }: any = await supabase.rpc('enroll_course', {
      p_course_id: selectedCourse.id,
      p_user_id: user.id
    })

    if (error) {
      alert('신청 오류: ' + error.message)
    } else {
      if (data.success) {
        const cancelGuide = cancelDeadline
          ? `\n\n※ 취소는 ${formatKoreanTime(cancelDeadline)}까지 강좌 카드의 [취소하기] 버튼이나 위쪽 [내 신청 내역]에서 할 수 있어요.`
          : '\n\n※ 취소는 강좌 카드의 [취소하기] 버튼이나 위쪽 [내 신청 내역]에서 할 수 있어요.'
        alert(data.message + cancelGuide)
        setShowModal(false)
        fetchCourses()
      } else {
        alert(data.message)
      }
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
    </div>
  )

  return (
    <div className="max-w-[90rem] mx-auto p-6 min-h-screen bg-gray-50/50">
      <header className="mb-12 text-center pt-8">
        <h1 className="text-5xl font-black text-gray-900 mb-4 tracking-tight">🏫 제4기 방과후학교 수강 신청</h1>
        <p className="text-gray-500 text-xl font-medium">원하는 강좌를 선택하여 선착순으로 신청하세요!</p>
        {enrollStart && (
          <div className={`inline-flex flex-col items-center gap-1 mt-6 px-6 py-3 rounded-2xl font-bold ${
            beforeStart ? 'bg-blue-50 text-blue-700 border-2 border-blue-200' : 'bg-green-50 text-green-700 border-2 border-green-200'
          }`}>
            <span className="text-lg">
              {beforeStart
                ? `⏰ ${formatKoreanTime(enrollStart)}부터 신청할 수 있어요`
                : `✅ 신청 진행 중 (${formatKoreanTime(enrollStart)}부터)`}
            </span>
            {cancelDeadline && (
              <span className="text-sm font-medium">사이트에서 취소는 {formatKoreanTime(cancelDeadline)}까지 가능</span>
            )}
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {courses.map((course) => (
          <div key={course.id} className="bg-white rounded-[2rem] shadow-xl shadow-gray-100/50 border border-gray-100 p-6 flex flex-col justify-between hover:scale-[1.02] transition-all duration-300">
            <div>
              <div className="flex justify-between items-start mb-6">
                <h2 className="text-[1.4rem] font-bold text-gray-800 leading-tight break-keep">{course.title}</h2>
                <div className="bg-blue-50 text-blue-600 px-3 py-1.5 rounded-2xl font-bold text-[0.7rem] shrink-0 ml-2">
                  정원 {course.max_capacity}명
                </div>
              </div>
              <div className="space-y-4 mb-8">
                <div className="flex items-center gap-3 text-gray-600 text-sm font-medium">
                  <img src="/teacher.png" alt="지도 교사" className="w-7 h-7 rounded-lg object-cover shrink-0" />
                  {course.instructor}
                </div>
                <div className="flex items-center gap-3 text-gray-600 text-sm font-medium">
                  <span className="w-7 h-7 flex items-center justify-center bg-gray-100 rounded-lg text-base">📅</span>
                  {course.schedule?.split(' / ')[0]}
                </div>
                {course.schedule?.split(' / ')[1] && (
                  <div className="flex items-center gap-3 text-gray-600 text-sm font-medium">
                    <span className="w-7 h-7 flex items-center justify-center bg-gray-100 rounded-lg text-base">🕒</span>
                    {course.schedule.split(' / ')[1]}
                  </div>
                )}
                <div className="flex items-center gap-3 text-gray-600 text-sm font-medium">
                  <span className="w-7 h-7 flex items-center justify-center bg-gray-100 rounded-lg text-base shrink-0">💰</span>
                  <div className="flex flex-col">
                    <span>
                      수강료:{' '}
                      {course.price === 0
                        ? <span className="font-bold text-green-600">무료</span>
                        : `${course.price.toLocaleString()}원`}
                    </span>
                    {course.price_note && (
                      <span className="text-xs text-green-700 mt-0.5">({course.price_note})</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
            
            <div className="pt-6 border-t border-gray-50 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-[0.6rem] text-gray-400 font-bold mb-1 uppercase tracking-widest">
                  {course.current_count >= course.max_capacity ? '대기 인원' : '현재 인원'}
                </span>
                <span className={`text-2xl font-black ${course.current_count >= course.max_capacity ? 'text-orange-500' : 'text-blue-600'}`}>
                  {course.current_count >= course.max_capacity 
                    ? `${course.waiting_count} ` 
                    : `${course.current_count} `}
                  <span className="text-sm text-gray-300 font-medium">
                    / {course.current_count >= course.max_capacity ? '15' : course.max_capacity}
                  </span>
                </span>
              </div>
              {mine[course.id] ? (
                <div className="flex items-center gap-2">
                  <div
                    className={`px-4 py-3 rounded-2xl font-black text-sm whitespace-nowrap ${
                      mine[course.id].status === 'approved'
                        ? 'bg-green-600 text-white'
                        : 'bg-orange-100 text-orange-700'
                    }`}
                  >
                    {mine[course.id].status === 'approved'
                      ? '신청 완료 ✓'
                      : `대기 ${mine[course.id].waiting_no}번`}
                  </div>
                  {canCancel ? (
                    <Button
                      variant="outline"
                      onClick={() => handleCancel(course)}
                      className="px-3 py-3 h-auto rounded-2xl font-bold text-sm text-red-600 border-red-200 hover:bg-red-50 whitespace-nowrap"
                    >
                      취소하기
                    </Button>
                  ) : (
                    <span className="text-[0.65rem] text-gray-400 font-medium leading-tight text-center">
                      취소는<br />구글챗 문의
                    </span>
                  )}
                </div>
              ) : beforeStart ? (
                <Button
                  disabled
                  className="px-5 py-6 rounded-2xl font-black text-sm bg-gray-100 text-gray-400 cursor-not-allowed shadow-none"
                >
                  오픈 전
                </Button>
              ) : (
              <Button 
                onClick={() => handleEnrollClick(course)}
                disabled={course.current_count >= course.max_capacity && course.waiting_count >= 15}
                className={`px-6 py-6 rounded-2xl font-black text-base transition-all shadow-lg ${
                  course.current_count >= course.max_capacity 
                  ? (course.waiting_count >= 15 
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed shadow-none' 
                      : 'bg-orange-500 hover:bg-orange-600 text-white shadow-orange-100')
                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-200 hover:shadow-blue-300'
                }`}
              >
                {course.current_count >= course.max_capacity 
                  ? (course.waiting_count >= 15 ? '마감' : '대기 신청') 
                  : '신청'}
              </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 신청 전 확인 안내 */}
      <div className="mt-12 mb-8 max-w-3xl mx-auto bg-amber-50 border-2 border-amber-200 rounded-[2rem] p-8">
        <h3 className="text-xl font-black text-amber-800 mb-4 flex items-center gap-2">⚠️ 신청 전 꼭 확인하세요</h3>
        <ul className="space-y-3 text-amber-900 font-bold text-base leading-relaxed">
          <li className="flex gap-2"><span>✔️</span><span>반드시 부모님과 상의 후 신청하세요!</span></li>
          <li className="flex gap-2"><span>✔️</span><span>방과후 수업 기간 중 다른 일정(학원, 가족 여행 등)이 있는지 꼭 확인 후 신청하세요!</span></li>
          <li className="flex gap-2"><span>✔️</span><span>기타 방과후학교 신청과 관련한 문의 사항은 엄인우 선생님에게 문의하세요~</span></li>
          <li className="flex gap-2"><span>✔️</span><span>신청 취소는 {cancelDeadline ? `${formatKoreanTime(cancelDeadline)}까지 ` : '신청 기간 동안 '}강좌 카드의 [취소하기] 버튼이나 위쪽 [내 신청 내역]에서 할 수 있어요.</span></li>
          <li className="flex gap-2"><span>✔️</span><span>신청 기간 이후에 취소를 원하는 경우 엄인우 선생님에게 구글챗으로 문의하세요.</span></li>
        </ul>
      </div>

      {/* 수강 신청 상세 모달 */}
      {showModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-[2.5rem] shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-10 relative animate-in fade-in zoom-in duration-300">
            <button onClick={() => setShowModal(false)} className="absolute top-8 right-8 text-gray-400 hover:text-gray-600 text-2xl">✕</button>
            
            <h2 className="text-3xl font-black mb-2 text-gray-900">📝 수강 신청서 작성</h2>
            <p className="text-blue-600 font-bold mb-8 flex items-center gap-2">
              <span className="bg-blue-100 px-2 py-0.5 rounded text-sm">강좌명</span> {selectedCourse?.title}
            </p>

            <div className="space-y-8">
              {/* 1. 개인정보 동의 */}
              <div className="p-6 bg-gray-50 rounded-3xl border border-gray-100">
                <p className="text-sm font-medium text-gray-700 leading-relaxed mb-4">
                  1. 수강신청서의 제출로 방과후학교 수강 관리 및 문자 전송을 위해 보호자와 학생의 성명과 휴대전화 번호 등의 개인정보를 활용하는 것에 동의하십니까? 
                  <span className="block mt-1 text-gray-400 text-xs">(개인정보보유기간: 제4기 방과후학교 운영기간)</span>
                </p>
                <div className="flex gap-4">
                  <label className={`flex-1 flex items-center justify-center p-4 rounded-2xl border-2 transition-all cursor-pointer font-bold ${formData.privacy_agreed ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 bg-white text-gray-400 hover:border-gray-300'}`}>
                    <input type="radio" className="hidden" name="privacy" checked={formData.privacy_agreed === true} onChange={() => setFormData({...formData, privacy_agreed: true})} /> 예
                  </label>
                  <label className={`flex-1 flex flex-col items-center justify-center p-4 rounded-2xl border-2 transition-all cursor-pointer font-bold ${formData.privacy_agreed === false ? 'border-red-400 bg-red-50 text-red-600' : 'border-gray-200 bg-white text-gray-400 hover:border-gray-300'}`}>
                    <input type="radio" className="hidden" name="privacy" checked={formData.privacy_agreed === false} onChange={() => setFormData({...formData, privacy_agreed: false})} /> 
                    <span>아니요</span>
                    <span className="text-[0.6rem] font-medium mt-1">(수강 신청 불가)</span>
                  </label>
                </div>
              </div>

              {/* 2~4. 학년/반/번호 */}
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-gray-500 ml-1">학년</label>
                  <select 
                    value={formData.grade} 
                    onChange={(e) => setFormData({...formData, grade: e.target.value})}
                    className="w-full p-4 bg-gray-50 border-none rounded-2xl font-bold focus:ring-2 focus:ring-blue-600 transition-all outline-none"
                  >
                    <option value="">선택</option>
                    {[1, 2, 3].map(v => <option key={v} value={v}>{v}학년</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-gray-500 ml-1">반</label>
                  <select 
                    value={formData.class_number} 
                    onChange={(e) => setFormData({...formData, class_number: e.target.value})}
                    className="w-full p-4 bg-gray-50 border-none rounded-2xl font-bold focus:ring-2 focus:ring-blue-600 transition-all outline-none"
                  >
                    <option value="">선택</option>
                    {[1, 2, 3, 4, 5, 6].map(v => <option key={v} value={v}>{v}반</option>)}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-gray-500 ml-1">번호</label>
                  <select 
                    value={formData.student_number} 
                    onChange={(e) => setFormData({...formData, student_number: e.target.value})}
                    className="w-full p-4 bg-gray-50 border-none rounded-2xl font-bold focus:ring-2 focus:ring-blue-600 transition-all outline-none"
                  >
                    <option value="">선택</option>
                    {Array.from({length: 22}, (_, i) => i + 1).map(v => <option key={v} value={v}>{v}번</option>)}
                  </select>
                </div>
              </div>

              {/* 5~7. 이름 및 연락처 */}
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-gray-500 ml-1">이름</label>
                  <input 
                    type="text" placeholder="실명을 입력해 주세요" 
                    value={formData.full_name} onChange={(e) => setFormData({...formData, full_name: e.target.value})}
                    className="w-full p-4 bg-gray-50 border-none rounded-2xl font-bold focus:ring-2 focus:ring-blue-600 transition-all outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-gray-500 ml-1">학생 연락처</label>
                  <input 
                    type="tel" placeholder="010-0000-0000" 
                    value={formData.phone_number} onChange={(e) => setFormData({...formData, phone_number: e.target.value})}
                    className="w-full p-4 bg-gray-50 border-none rounded-2xl font-bold focus:ring-2 focus:ring-blue-600 transition-all outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-gray-500 ml-1">학부모 연락처</label>
                  <input 
                    type="tel" placeholder="010-0000-0000" 
                    value={formData.parent_phone_number} onChange={(e) => setFormData({...formData, parent_phone_number: e.target.value})}
                    className="w-full p-4 bg-gray-50 border-none rounded-2xl font-bold focus:ring-2 focus:ring-blue-600 transition-all outline-none"
                  />
                </div>
              </div>

              <Button 
                onClick={submitEnrollment}
                className="w-full py-8 bg-blue-600 hover:bg-blue-700 text-white rounded-[2rem] font-black text-xl shadow-xl shadow-blue-100 transition-all active:scale-95 mt-6"
              >
                제출 및 신청 완료
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
