"use client";
import { eulReul } from "@/lib/josa";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  WIZ,
  STEP2,
  SUBSTANCE_TIP,
  DETAILS,
  DEFAULT_VALUES,
  filled,
  validateRequired,
  activeRequired,
  labelMap,
  type Cat,
  type Field,
  type Values,
} from "@/lib/rfq-schema";
import { RfqField } from "@/components/RfqField";
import { Advisor } from "@/components/Advisor";
import { ChatRequest } from "@/components/ChatRequest";
import {
  clearDraft,
  loadDraft,
  saveDraft,
  type Draft,
  type GuestContact,
} from "@/components/app/AppState";
import { retryAttachment } from "@/components/app/AttachmentRetry";
import { GuestVerify } from "@/components/GuestVerify";
import { PRESETS, presetItems } from "@/lib/presets";
import { DesignHints } from "@/components/guide/DesignHints";
import { requestChecks } from "@/lib/design-guide";
import { needsCda } from "@/lib/request-policy";
import { CONFID_LABEL } from "@/lib/confid-label";
import { businessDayLabel } from "@/lib/dates";
import { AttachmentNotice } from "@/components/AttachmentNotice";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { KINDS, isKind, type Kind } from "@/lib/study-kinds";
import { Ban } from "@/components/cro/CroStory";
import { useLeaveGuard } from "@/components/cro/leave-guard";
import { hm } from "@/lib/cro-due";
import { postJson, sendKeyFor, type SendKey } from "@/components/ui/send-result";

const KIND_ORDER: Kind[] = ["tox", "pd", "pk", "other"];
/** 갈래 탭 이름 (홈 칩과 같은 말, 시안 r-new seg) */
const KIND_SHORT: Record<Kind, string> = { tox: "독성", pd: "효력", pk: "약동학", other: "개별 분석" };
import "./request.css";

type Contact = {
  company: string;
  name: string;
  dept: string;
  email: string;
  phone: string;
  orgType: string;
};
type FileMeta = { name: string; size: number };
/** 분야의 시험 종류 칸 (ChatRequest 와 같은 기준) */
const itemsField = (cat: Cat) => DETAILS[cat]?.find((f) => f.id === "items" || f.id === "segment");
const STEPS = [
  "시험과 물질",
  "일정과 요청 조건",
  "자료와 정보 공개",
  "확인하고 보내기",
];
const FIELD_LABELS: Record<string, string> = {
  purpose: "의뢰 목적",
  intent: "요청 성격",
  devField: "개발 분야",
  authority: "자료 제출처",
  substance: "시험물질명 또는 코드명",
  start: "희망 착수 시기",
  replyBy: "견적 회신 희망일",
  budget: "예산 범위",
  croCount: "받을 견적 수",
  nominees: "지명 기관",
  nomineesOnly: "지명 기관에만 안내",
  confid: "CDA",
  categories: "시험 항목",
  notes: "추가 설명",
};
const sameFile = (a: FileMeta, b: FileMeta) =>
  a.name === b.name && a.size === b.size;
const initial = (): Values => ({ ...DEFAULT_VALUES });


/** 로그인 전 요청서의 임시 저장 자리 */
const GUEST = "guest";
const SAVE_FAIL = "임시 저장하지 못했어요. 이 화면을 닫으면 쓴 내용이 사라져요.";
const EMPTY_CONTACT: GuestContact = { email: "", company: "", name: "", phone: "" };

export function NewRequest({
  contact,
  userId,
  preview = false,
  guest = false,
}: {
  contact: Contact;
  userId: string;
  preview?: boolean;
  /** 로그인 전 방문자. 보내기를 누르면 같은 화면에서 이메일을 확인하고 쓴 요청서를 그대로 접수한다 */
  guest?: boolean;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const [phase, setPhase] = useState<"start" | "advisor" | "edit" | "chat">("start");
  /** 네 갈래 첫 화면에서 고른 갈래. 있으면 시험 항목을 그 갈래 것만 보여 준다 (이미 고른 항목은 남긴다) */
  const [kind, setKind] = useState<Kind | null>(null);
  /** 주소에 갈래 없이 들어왔을 때(앱의 "새 요청" 등) 시작 화면에서 고른 갈래. Tox는 길이 둘이라 한 번 더 고른다 */
  const [fork, setFork] = useState<Kind | null>(null);
  /** 주소(?kind=)로 들어온 갈래. 쓰던 초안의 갈래와 다르면 "그 갈래로 새로 쓰기"를 보여 준다 */
  const [askKind, setAskKind] = useState<Kind | null>(null);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Values>(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [missingFiles, setMissingFiles] = useState<FileMeta[]>([]);
  const [resume, setResume] = useState<Draft | null>(null);
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** 칸 바로 아래 오류 (시안 FORM ferr). 칸을 고치면 그 칸 오류만 지운다 */
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [pendingNo, setPendingNo] = useState<string>();
  const sendKey = useRef<SendKey | undefined>(undefined);
  const [preset, setPreset] = useState("");
  const [undo, setUndo] = useState<Values | null>(null);
  const [editingReview, setEditingReview] = useState(false);
  // 로그인 전: 담당자 정보와 인증 창
  const [guestContact, setGuestContact] = useState<GuestContact>(EMPTY_CONTACT);
  const [pendingToken, setPendingToken] = useState<string>();
  // 인증번호를 받은 뒤 요청서를 고치면 맡겨 둔 내용과 달라진다. 그때는 번호를 새로 받는다
  const [tokenSig, setTokenSig] = useState("");
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const own = loadDraft(userId);
      // 로그인 전에 쓰던 요청서가 있으면 로그인 뒤에도 이어서 쓸 수 있게 한다
      let draft = own ?? (guest ? null : loadDraft(GUEST));
      // 인증번호를 받아 둔 요청서가 메일 버튼으로 이미 접수됐으면 이어 쓰기를 권하지 않는다
      if (draft?.pendingToken) {
        const r = await fetch(`/api/rfq/pending/status?token=${encodeURIComponent(draft.pendingToken)}`).then((x) => x.json()).catch(() => null);
        if (r?.claimed) {
          clearDraft(own ? userId : GUEST);
          if (guest) setNotice(`메일의 버튼으로 요청서 ${r.rfqNo}를 이미 접수했어요. 로그인하면 진행 상황을 볼 수 있어요.`);
          draft = null;
        }
      }
      if (!alive) return;
      setResume(draft);
      setReady(true);
      // 시작 화면(/request)에서 고른 길: 제안 받기 또는 바로 작성 (작성 중인 초안이 있으면 이어 쓰기를 먼저 보여 준다)
      // ?kind=tox|pd|pk|other 는 네 갈래 첫 화면에서 고른 갈래. 시험 항목을 그 갈래 것만 보여 준다 (start() 참고)
      const sp = new URLSearchParams(window.location.search);
      const chosen = sp.get("start");
      const ak = sp.get("kind");
      setAskKind(isKind(ak) ? ak : null);
      if (chosen === "advisor" && !draft) setPhase("advisor");
      else if ((chosen === "manual" || sp.get("preset")) && !draft) start();
    })();
    return () => {
      alive = false;
    };
  }, [userId, guest]);
  useEffect(() => {
    if (!ready || (phase !== "edit" && phase !== "chat")) return;
    const ok = saveDraft(userId, {
      version: 2,
      q: step,
      phase: step === 3 ? "review" : "edit",
      values,
      files: [
        ...missingFiles,
        ...files.map(({ name, size }) => ({ name, size })),
      ],
      pendingNo,
      sendKey: sendKey.current,
      ...(kind ? { kind } : {}),
      ...(guest ? { contact: guestContact, pendingToken } : {}),
      updatedAt: new Date().toISOString(),
    });
    const now = Date.now();
    if (ok) setSavedAt(now);
    setSaveState(ok ? `임시 저장 ${hm(now)}` : SAVE_FAIL);
  }, [userId, ready, phase, step, values, files, missingFiles, pendingNo, kind, guest, guestContact, pendingToken]);
  useEffect(() => {
    if (phase === "edit") title.current?.focus();
  }, [phase, step]);
  const saveFailed = saveState === SAVE_FAIL;
  const typed = (Array.isArray(values.categories) && values.categories.length > 0) || !!values.substance;
  // 화면 안 링크로 나갈 때 확인 창 (시안 r-new · r-new2 · r-new4 leave). 새로고침·탭 닫기는 이 브라우저에 임시 저장돼 있어 보내는 중이거나 저장 실패일 때만 막는다
  useLeaveGuard({
    dirty: (phase === "edit" || phase === "chat") && typed && !pendingNo,
    unloadDirty: busy || saveFailed,
    what: "요청서",
    savedAt: saveFailed ? null : savedAt,
    savedNote: phase === "chat" ? "답한 내용은 이 브라우저에 임시 저장되어 있습니다." : "쓴 내용은 이 브라우저에 임시 저장되어 있습니다.",
  });
  const set = (id: string, value: string | string[] | boolean) => {
    setValues((old) => ({ ...old, [id]: value }));
    setError("");
    setFieldErr((old) => (old[id] ? Object.fromEntries(Object.entries(old).filter(([k]) => k !== id)) : old));
  };
  /** 칸 오류를 걸고 첫 오류 칸으로 옮긴다 */
  const showFieldErr = (errs: Record<string, string>) => {
    setFieldErr(errs);
    const first = Object.keys(errs)[0];
    if (first) requestAnimationFrame(() => document.getElementById(`${first}-err`)?.scrollIntoView({ block: "center" }));
  };
  const cats = (
    Array.isArray(values.categories) ? values.categories : []
  ) as Cat[];
  // 독성시험은 시험만 고르면 대화형 빠른 견적으로 넘어간다. 상세 조건은 기관을 고른 뒤 2차로 (2026-11-05 결정).
  // 효력·약동학·개별 분석은 설계 입력이 요청서의 본문이라 기존 단계를 그대로 쓴다
  const quick = (!kind || kind === "tox") && !pendingNo && step === 0;
  const toChat = () => {
    const errs: Record<string, string> = {};
    if (!cats.length) errs.categories = "시험 항목을 하나 이상 골라 주세요.";
    if (!values.purpose) errs.purpose = "의뢰 목적을 골라 주세요.";
    if (Object.keys(errs).length) return showFieldErr(errs);
    setValues((old) => ({ ...old, intent: old.intent || "비교 견적" }));
    setError("");
    setPhase("chat");
  };
  const go = (n: number) => {
    setStep(n);
    setError("");
    setFieldErr({});
    window.scrollTo(0, 0);
  };
  const editSection = (n: number) => {
    setEditingReview(true);
    go(n);
  };
  const applyPreset = async (key: string, replace = false) => {
    const p = PRESETS.find((x) => x.key === key);
    if (!p) return;
    if (
      replace &&
      cats.length &&
      !(await confirm({ title: "시험 항목을 이 구성으로 바꿀까요?", body: "시험 항목과 항목별 상세 조건이 바뀝니다. 일정·물질·첨부는 그대로 둡니다.", confirmLabel: "바꾸기" }))
    )
      return;
    setUndo(values);
    const next = { ...values };
    if (replace) {
      next.categories = [];
      Object.keys(next)
        .filter((k) => k.includes("."))
        .forEach((k) => delete next[k]);
    }
    const add = (k: string, a: string[]) => {
      next[k] = [
        ...new Set([
          ...(Array.isArray(next[k]) ? (next[k] as string[]) : []),
          ...a,
        ]),
      ];
    };
    for (const it of presetItems(p)) {
      add("categories", [it.category]);
      const f = DETAILS[it.category as Cat]?.find(
        (x) => x.id === "items" || x.id === "segment",
      );
      if (f && it.item !== it.category)
        add(`${it.category}.${f.id}`, [it.item]);
      if (it.requestSpecies?.length)
        add(`${it.category}.species`, it.requestSpecies);
      if (
        it.method &&
        DETAILS[it.category as Cat]?.some((x) => x.id === "method")
      )
        add(`${it.category}.method`, [
          it.method.replace(/\(관찰 14일\)/, "").trim(),
        ]);
    }
    next.presetKey = p.key;
    setValues(next);
    setError("");
  };
  const start = (picked?: Kind) => {
    setValues(initial());
    setFiles([]);
    setMissingFiles([]);
    setPendingNo(undefined);
    setPendingToken(undefined);
    setResume(null);
    setPhase("edit");
    go(0);
    const sp = new URLSearchParams(window.location.search);
    const k = picked ?? sp.get("kind");
    // 시작 화면에서 고른 갈래는 주소에도 남겨 새로고침·뒤로 가기 뒤에도 같은 요청서가 열리게 한다
    if (picked) {
      sp.set("start", "manual");
      sp.set("kind", picked);
      window.history.replaceState(null, "", `${window.location.pathname}?${sp}`);
    }
    if (isKind(k)) {
      setKind(k);
      // Tox는 대분류가 많아 미리 고르지 않는다. PD·PK·Other는 대표 항목 하나를 골라 둔다
      // ?cat= 은 소개 페이지에서 고른 시험 하나. 그 갈래의 항목일 때만 미리 체크한다
      const cat = sp.get("cat");
      const pre = cat && KINDS[k].cats.includes(cat as Cat) ? cat : k !== "tox" ? KINDS[k].cats[0] : null;
      if (pre) setValues({ ...initial(), categories: [pre] });
    } else setKind(null);
    const key = sp.get("preset");
    if (key) {
      setPreset(key);
      applyPreset(key);
    }
    // 홈 입력창에 적은 시험물질 이름 (시안 r-home)
    const sub = sp.get("substance")?.trim();
    if (sub) setValues((v) => ({ ...v, substance: sub.slice(0, 100) }));
  };
  const field = (f: Field, id = f.id) => (
    <RfqField
      key={id}
      id={id}
      field={{
        ...f,
        label: f.label || FIELD_LABELS[f.id] || f.id,
        // 조건부 필수 칸(PK 동물 시험의 군 수 등)은 조건이 켜지면 필수로 보인다
        required: f.required || (!!f.requiredIf && id.includes(".") && activeRequired(id.slice(0, id.lastIndexOf(".")) as Cat, values).some((x) => x.id === f.id)),
      }}
      values={values}
      onChange={set}
      error={fieldErr[id]}
      files={files}
      onFiles={(next) => {
        setFiles(next);
        setMissingFiles((old) =>
          old.filter((m) => !next.some((f) => sameFile(m, f))),
        );
      }}
    />
  );
  const baseFields = (ids: string[]) =>
    ids.map((id) => {
      const wiz = WIZ.find((w) => w.fields.some((f) => f.id === id))!;
      const f = wiz.fields.find((f) => f.id === id)!;
      if (id === "categories" && kind) {
        const keep = cats.filter((c) => !KINDS[kind].cats.includes(c as Cat));
        return field({ ...f, help: undefined, options: [...KINDS[kind].cats, ...keep] });
      }
      // 공개 범위는 시안 질문 그대로 (r-new3). 안내 문장은 화면 위 한 줄에 있다
      if (id === "confid") return field({ ...f, label: "CDA가 필요한가요?" });
      return field({ ...f, help: f.help || wiz.sub });
    });
  // 로그인 전에는 담당자 정보를 보내기 직전 확인 창에서 받는다
  const contactOk = guest || !!(contact.company && contact.name && contact.email);
  // "지명 기관에만 안내"는 지명 기관을 고른 경우에만 보인다 (서버도 지명 기관이 없으면 무시한다)
  const hasNominees = Array.isArray(values.nominees) && values.nominees.length > 0;
  const sig = useMemo(
    () => JSON.stringify([values, files.map((f) => [f.name, f.size])]),
    [values, files],
  );
  const checks = requestChecks(values);
  const submit = async () => {
    if (busy || preview) return;
    const payload = {
      ...contact,
      ...values,
      source: "app",
      submittedStep: "2",
    };
    // 로그인 전에는 담당자 칸을 아직 받지 않았으니 요청 내용만 본다
    const invalid = validateRequired(
      guest ? { ...payload, company: "-", name: "-", email: "check@danchu.kr" } : payload,
    );
    if (invalid) {
      const missing = WIZ.flatMap((w) => w.fields).find(
        (f) => f.required && !filled(values, f.id),
      );
      if (missing)
        setStep(
          ["purpose", "intent", "categories", "substance"].includes(missing.id)
            ? 0
            : missing.id === "croCount"
              ? 1
              : missing.id === "confid"
                ? 2
                : 3,
        );
      setError(invalid);
      return;
    }
    if (missingFiles.length) {
      setError("저장된 첨부파일을 다시 선택하거나 목록에서 제외해 주세요.");
      return;
    }
    if (guest) {
      setVerifyOpen(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      let no = pendingNo;
      if (!no) {
        // 보내기 전에 열쇠를 초안에 남긴다. 응답을 못 받고 새로고침해도 같은 요청서로 다시 보낸다
        sendKey.current = sendKeyFor(sendKey.current, payload);
        const draft = loadDraft(userId);
        if (draft) saveDraft(userId, { ...draft, sendKey: sendKey.current });
        // 첨부는 아래에서 한 개씩 올리고, 다 올린 뒤 finish() 가 참여 안내를 시작한다
        const { ok, data: d, unknown } = await postJson<{ rfqNo?: string }>("/api/rfq", { payload, files: [], key: sendKey.current.key });
        if (unknown) throw new Error("요청서가 접수됐는지 확인하지 못했어요. 인터넷 연결을 확인하고 다시 보내 주세요.");
        if (!ok || !d.rfqNo)
          throw new Error(
            d.error || "요청서를 접수하지 못했어요. 잠시 후 다시 보내 주세요.",
          );
        no = d.rfqNo;
        setPendingNo(no);
        saveDraft(userId, {
          version: 2,
          q: 3,
          phase: "review",
          values,
          files: files.map(({ name, size }) => ({ name, size })),
          pendingNo: no,
          updatedAt: new Date().toISOString(),
        });
      }
      const failed: string[] = [];
      for (const f of files) {
        try {
          if (!(await retryAttachment(no, f))) failed.push(f.name);
        } catch {
          failed.push(f.name);
        }
      }
      if (failed.length)
        throw new Error(
          `요청서 ${eulReul(no)} 접수했어요. 첨부 ${failed.length}개를 올리지 못했어요: ${failed.join(", ")}. 다시 올리거나 지금 있는 첨부로 참여 안내를 보낼 수 있어요.`,
        );
      await finish(no);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "요청서를 접수하지 못했어요. 잠시 후 다시 보내 주세요.",
      );
    } finally {
      setBusy(false);
    }
  };
  /** 첨부까지 올라간 요청의 참여 안내를 시작하고 완료 화면으로. 시작 호출이 실패해도 요청 화면에서 다시 보내거나 다음 예약 작업(매일 오전 9시)이 시작한다 */
  const finish = async (no: string) => {
    await fetch(`/api/rfq/${encodeURIComponent(no)}/start`, { method: "POST" }).catch(() => null);
    clearDraft(userId);
    router.push(`/app/new/done?no=${encodeURIComponent(no)}`);
  };
  const sendWithoutFailed = async () => {
    if (!pendingNo || busy) return;
    setBusy(true);
    setError("");
    try {
      await finish(pendingNo);
    } finally {
      setBusy(false);
    }
  };
  const verifyModal = guest && (verifyOpen || pendingToken) && (
        <GuestVerify
          open={verifyOpen}
          values={{ ...values, source: "app", submittedStep: "2" }}
          files={files}
          contact={guestContact}
          onContact={setGuestContact}
          token={pendingToken && tokenSig === sig ? pendingToken : undefined}
          onToken={(t) => {
            setPendingToken(t);
            setTokenSig(sig);
          }}
          onClose={() => setVerifyOpen(false)}
          onDone={(no) => {
            clearDraft(GUEST);
            // 새 로그인 세션으로 화면 전체를 다시 그린다
            window.location.assign(`/app/new/done?no=${encodeURIComponent(no)}`);
          }}
        />
      );
  if (!ready) return <p role="status">요청서 불러오는 중</p>;
  if (phase === "advisor")
    return (
      <div className="request">
        <Advisor
          onManual={() => {
            setPhase("edit");
            go(0);
          }}
          onApply={(patch) => {
            // 설문 뒤에는 대화형 빠른 견적으로. 요청 성격은 빠른 견적이라 비교 견적으로 둔다
            setValues((old) => ({ ...old, ...patch, intent: old.intent || "비교 견적" }));
            setPhase("chat");
          }}
        />
      </div>
    );
  if (phase === "start")
    return (
      <div className="request">
        {fork === "tox" ? (
          <button type="button" className="crumb" style={{ background: "none", border: 0, padding: 0 }} onClick={() => setFork(null)}>
            다른 시험 고르기
          </button>
        ) : (
          <Link className="crumb" href={guest ? "/request" : "/app"}>
            {guest ? "견적 요청" : "내 견적 요청"}
          </Link>
        )}
        <h1>{fork === "tox" ? KINDS.tox.name : "새 견적 요청"}</h1>
        <p className="request__lead">
          {fork === "tox" ? KINDS.tox.lead : resume ? "" : "고른 종류에 맞는 요청서가 열려요."}
        </p>
        {notice && (
          <p className="note note--tint" role="status">
            {notice}
          </p>
        )}
        {resume && (
          <section className="request__resume">
            <h2>쓰던 요청서가 있어요</h2>
            <p>
              {resume.kind ? `${KINDS[resume.kind].name} · ` : ""}
              {String(resume.values.substance || "시험물질명 미입력")} ·{" "}
              {STEPS[resume.q]}
            </p>
            <p className="fld__help">
              이 브라우저에 저장된 내용이에요. 첨부파일은 다시 골라 주세요.
            </p>
            <div className="request__actions">
              <button
                className="b1"
                onClick={() => {
                  setValues(resume.values);
                  setStep(resume.q);
                  setPendingNo(guest ? undefined : resume.pendingNo);
                  sendKey.current = resume.sendKey;
                  setMissingFiles(resume.files);
                  setKind(resume.kind ?? null);
                  if (guest) {
                    setGuestContact(resume.contact ?? EMPTY_CONTACT);
                    setPendingToken(resume.pendingToken);
                  } else if (resume.contact) clearDraft(GUEST);
                  setPhase(resume.values.advisorUsed === "예" && !resume.pendingNo ? "chat" : "edit");
                }}
              >
                이어서 쓰기
              </button>
              <button
                className="b2"
                onClick={async () => {
                  if (
                    await confirm({ title: "쓰던 요청서를 지울까요?", body: "이 브라우저에 임시 저장된 요청서가 지워집니다. 이미 접수한 요청서는 지워지지 않습니다.", confirmLabel: "지우고 새로 쓰기", danger: true })
                  ) {
                    clearDraft(userId);
                    if (!guest) clearDraft(GUEST);
                    // 주소에 갈래나 패키지가 있으면 그 요청서로, 없으면 갈래 고르기로 돌아간다
                    const sp = new URLSearchParams(window.location.search);
                    if (sp.get("kind") || sp.get("preset")) start();
                    else setResume(null);
                  }
                }}
              >
                {askKind && askKind !== resume.kind ? `${KINDS[askKind].name}으로 새로 쓰기` : "새로 쓰기"}
              </button>
            </div>
          </section>
        )}
        {!resume && fork !== "tox" && (
          <div className="request__paths request__kinds">
            {KIND_ORDER.map((k) => (
              <button key={k} type="button" onClick={() => (k === "tox" ? setFork("tox") : start(k))}>
                <b>
                  {KINDS[k].tag} <em>{KINDS[k].name}</em>
                </b>
                <span>{KINDS[k].lead}</span>
              </button>
            ))}
          </div>
        )}
        {!resume && fork === "tox" && (
          <div className="request__paths">
            <button onClick={() => setPhase("advisor")}>
              <b>필요한 시험 찾아보기</b>
              <span>
                개발 상황을 고르면 해당하는 가이드라인 기준을 보여 줘요.
              </span>
            </button>
            <button onClick={() => start("tox")}>
              <b>시험 직접 고르기</b>
              <span>필요한 시험을 알고 있을 때</span>
            </button>
          </div>
        )}
      </div>
    );
  if (phase === "chat")
    return (
      <>
        <ChatRequest
          values={values}
          onChange={set}
          onSubmit={submit}
          busy={busy}
          error={error}
          saveState={saveFailed ? "" : saveState}
          saveFailed={saveFailed ? SAVE_FAIL : undefined}
          closeHref={guest ? "/request" : "/app"}
          preview={preview}
        />
        {verifyModal}
      </>
    );
  const labels = labelMap();
  return (
    <div className="request">
      <div className="request__top">
        <Link className="crumb" href={guest ? "/" : "/app"}>
          닫기
        </Link>
        <span role="status" className="fld__help">
          {saveFailed ? "" : saveState}
        </span>
      </div>
      {saveFailed && <Ban tone="bad">{SAVE_FAIL}</Ban>}
      {kind && !pendingNo && (
        <div className="seg rq-kinds" role="group" aria-label="시험 종류">
          {KIND_ORDER.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={k === kind}
              disabled={busy}
              onClick={async () => {
                if (k === kind) return;
                if (typed && !(await confirm({ title: "쓰던 요청서를 지울까요?", body: "이 브라우저에 임시 저장된 요청서가 지워집니다. 이미 접수한 요청서는 지워지지 않습니다.", confirmLabel: "지우고 새로 쓰기", danger: true }))) return;
                start(k);
              }}
            >
              {KIND_SHORT[k]}
            </button>
          ))}
        </div>
      )}
      {!quick && <nav className="request__steps" aria-label="견적 요청 작성 단계">
        {STEPS.map((s, i) => (
          <button
            type="button"
            key={s}
            aria-current={step === i ? "step" : undefined}
            disabled={busy || (!!pendingNo && i !== 3)}
            onClick={() => go(i)}
          >
            <span>{i + 1}</span>
            {s}
          </button>
        ))}
      </nav>}
      <h1 ref={title} tabIndex={-1}>
        {quick ? "시험 고르기" : step === 3 ? "이대로 보낼까요?" : STEPS[step]}
      </h1>
      <p className="request__lead">
        {step === 0
          ? "알고 있는 조건만 입력하세요."
          : step === 1
            ? `회신 기한을 비워 두면 평일 7일 뒤(${businessDayLabel(7)})로 정해져요.`
            : step === 2
              ? "회사명과 연락처는 선정한 기관만 볼 수 있습니다. CDA를 고르면 첨부파일은 기관별 체결을 확인한 뒤 공개합니다."
              : ""}
      </p>
      {pendingNo && (
        <Ban action={<Link className="b2 bsm" href={`/app/r/${pendingNo}`}>요청 보기</Link>}>
          요청서 {eulReul(pendingNo)} 접수했어요. 첨부가 모두 올라가면 참여 안내를 보내요.
        </Ban>
      )}
      <fieldset disabled={busy || !!pendingNo} className="request__fieldset">
        {step === 0 && (
          <>
            <section className="request__section">
              <div className="request__section-head">
                <h2>{kind ? `시험 항목 · ${KINDS[kind].name}` : "시험 항목"}</h2>
                {/* 가이드라인 찾기와 시험 구성은 독성시험용이라 PD·PK·Other 에서는 숨긴다 */}
                {(!kind || kind === "tox") && (
                  <button
                    type="button"
                    className="btxt"
                    onClick={() => setPhase("advisor")}
                  >
                    필요한 시험 찾아보기
                  </button>
                )}
              </div>
              {baseFields(["categories"])}
              {(!kind || kind === "tox") && (
              <details className="request__details">
                <summary>시험 구성 고르기</summary>
                <label className="fld">
                  <span>시험 구성</span>
                  <select
                    className="sel"
                    value={preset}
                    onChange={(e) => setPreset(e.target.value)}
                  >
                    <option value="">구성 선택</option>
                    {PRESETS.map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="fld__help">
                  {PRESETS.find((p) => p.key === preset)?.desc}
                </p>
                <div className="request__actions">
                  <button
                    type="button"
                    className="b2"
                    disabled={!preset}
                    onClick={() => applyPreset(preset)}
                  >
                    현재 선택에 추가
                  </button>
                  <button
                    type="button"
                    className="b2"
                    disabled={!preset}
                    onClick={() => applyPreset(preset, true)}
                  >
                    이 구성으로 바꾸기
                  </button>
                  {undo && (
                    <button
                      className="btxt"
                      type="button"
                      onClick={() => {
                        setValues(undo);
                        setUndo(null);
                      }}
                    >
                      구성 적용 되돌리기
                    </button>
                  )}
                </div>
              </details>
              )}
            </section>
            {quick && cats.some((c) => itemsField(c)) && (
              <section className="request__section">
                <h2>시험 종류</h2>
                <div className="request__fields">
                  {cats.map((c) => {
                    const f = itemsField(c);
                    if (!f) return null;
                    return [
                      field({ ...f, label: c, help: undefined }, `${c}.${f.id}`),
                      ...activeRequired(c, values).map((x) => field(x, `${c}.${x.id}`)),
                    ];
                  })}
                </div>
              </section>
            )}
            <section className="request__section">
              <h2>{quick ? "의뢰 개요" : "물질과 의뢰 목적"}</h2>
              <div className="request__fields">
                {baseFields(quick ? ["purpose", "devField", "authority"] : ["substance", "purpose", "intent", "devField", "authority"])}
              </div>
            </section>
            {!quick && cats
              .filter((c) => DETAILS[c])
              .map((c) => (
                <details className="request__details" key={c} open={activeRequired(c, values).length > 0 || undefined}>
                  <summary>
                    {c} 상세 조건 <span>{activeRequired(c, values).length ? "필수 포함" : "선택 입력"}</span>
                  </summary>
                  <div className="request__fields">
                    {c === "일반독성" && (
                      <DesignHints
                        values={values}
                        onFill={(patch) =>
                          setValues((old) => ({ ...old, ...patch }))
                        }
                      />
                    )}
                    {DETAILS[c].map((f) => field(f, `${c}.${f.id}`))}
                  </div>
                </details>
              ))}
            {!quick && <div className="note note--tint" style={{ flexDirection: "column", gap: 4 }}>
              <b style={{ fontWeight: 600 }}>{SUBSTANCE_TIP.lead}</b>
              <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
                {SUBSTANCE_TIP.items.map((t) => <li key={t}>{t}</li>)}
              </ul>
            </div>}
            {!quick && STEP2.map((g) => (
              <details className="request__details" key={g.title}>
                <summary>
                  {g.title} <span>선택 입력</span>
                </summary>
                <p className="fld__help">
                  비워 둔 조건은 기관이 회신에서 제안해요.
                </p>
                <div className="request__fields">
                  {g.fields
                    .filter((f) => f.type !== "file" && f.id !== "sendWith")
                    .map((f) => field(f))}
                </div>
              </details>
            ))}
          </>
        )}
        {step === 1 && (
          <section className="request__section request__fields">
            {baseFields(["start", "replyBy", "budget", "croCount", "nominees", ...(hasNominees ? ["nomineesOnly"] : [])])}
            <p className="fld__help">
              시험 분야가 맞는 승인 기관에 참여 안내가 가요. 참여한 기관이
              고른 수보다 적으면 받는 견적도 그만큼 줄어들 수 있어요.
            </p>
          </section>
        )}
        {step === 2 && (
          <section className="request__section request__fields">
            {baseFields(["confid"])}
            <AttachmentNotice cda={needsCda(values.confid)} />
            {STEP2.flatMap((g) => g.fields)
              .filter((f) => f.type === "file" || f.id === "sendWith")
              .map((f) => field(f))}
            {baseFields(["notes"])}
          </section>
        )}
        {step === 3 && (
          <>
            {guest ? (
              <section className="request__section">
                <h2>담당자</h2>
                {guestContact.email ? (
                  <>
                    <p>
                      {guestContact.company} · {guestContact.name}
                    </p>
                    <p>{guestContact.email}</p>
                  </>
                ) : (
                  <p className="fld__help">
                    보내기를 누르면 이메일 인증 뒤 접수돼요.
                  </p>
                )}
              </section>
            ) : (
              <section className="request__section">
                <h2>담당자</h2>
                <p>
                  {contact.company} · {contact.name}
                </p>
                <p>{contact.email}</p>
                {preview ? <p>체험 화면에서는 예시 담당자 정보가 표시돼요.</p> : <Link href="/app/profile">담당자 정보 수정</Link>}
                {!contactOk && (
                  <p role="alert">
                    회사·기관명과 성명을 프로필에서 입력해 주세요.
                  </p>
                )}
              </section>
            )}
            <h2 className="request__group">요청 내용</h2>
            {[0, 1, 2].map((section) => {
              const ids =
                section === 0
                  ? [
                      "categories",
                      "substance",
                      "purpose",
                      "intent",
                      "devField",
                      "authority",
                    ]
                  : section === 1
                    ? ["start", "replyBy", "budget", "croCount", "nominees", ...(hasNominees ? ["nomineesOnly"] : [])]
                    : ["confid", "notes"];
              return (
                <section className="request__section" key={section}>
                  <div className="request__section-head">
                    <h2>{STEPS[section]}</h2>
                    <button
                      className="btxt"
                      type="button"
                      onClick={() => editSection(section)}
                    >
                      고치기
                    </button>
                  </div>
                  <dl className="request__summary">
                    {ids.map((id) => (
                      <div key={id}>
                        <dt>{FIELD_LABELS[id]}</dt>
                        <dd>
                          {Array.isArray(values[id])
                            ? (values[id] as string[]).join(", ") || "미선택"
                            : typeof values[id] === "boolean" || id === "nomineesOnly"
                              ? values[id] === true ? "예" : "아니요"
                              : id === "confid" ? CONFID_LABEL[String(values[id])] ?? "입력하지 않음"
                              : String(values[id] || "입력하지 않음")}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              );
            })}
            <details className="request__details">
              <summary>입력한 상세 조건 확인</summary>
              <dl className="request__summary">
                {Object.entries(values)
                  .filter(
                    ([id, v]) =>
                      !FIELD_LABELS[id] &&
                      !id.startsWith("agree") &&
                      !id.startsWith("advisor") &&
                      id !== "presetKey" &&
                      filled(values, id) &&
                      labels[id],
                  )
                  .map(([id, v]) => (
                    <div key={id}>
                      <dt>{labels[id]}</dt>
                      <dd>{Array.isArray(v) ? v.join(", ") : String(v)}</dd>
                    </div>
                  ))}
              </dl>
            </details>
            {Array.isArray(values.advisorAsk) &&
              values.advisorAsk.length > 0 && (
                <details className="request__details">
                  <summary>
                    기관에 확인할 사항 {values.advisorAsk.length}개
                  </summary>
                  <ul>
                    {values.advisorAsk.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </details>
              )}
            <section className="request__section">
              <h2>첨부파일 {files.length + missingFiles.length}개</h2>
              {files.length ? (
                <ul>
                  {files.map((f) => (
                    <li key={`${f.name}-${f.size}`}>{f.name} · 선택됨</li>
                  ))}
                </ul>
              ) : (
                <p className="fld__help">선택된 파일이 없어요.</p>
              )}
              <button
                type="button"
                className="btxt"
                onClick={() => editSection(2)}
              >
                첨부 고치기
              </button>
            </section>
            {checks.length > 0 && (
              <details className="request__details">
                <summary>보내기 전에 확인할 사항</summary>
                <ul>
                  {checks.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
                <p className="fld__help">
                  참고 안내예요. 입력한 내용으로 요청할 수 있어요.
                </p>
              </details>
            )}
            <section className="request__section request__fields">
              {WIZ[WIZ.length - 1].fields.map((f) => field(f))}
            </section>
          </>
        )}
      </fieldset>
      {missingFiles.length > 0 && (
        <section className="note note--warn request__missing">
          <b>다시 선택해야 하는 첨부파일</b>
          <p>
            파일 내용은 브라우저에 저장하지 않아요. 같은 파일을 선택하거나
            요청에서 제외해 주세요.
          </p>
          {missingFiles.map((f) => (
            <div key={`${f.name}-${f.size}`}>
              <span>{f.name}</span>
              <button
                type="button"
                className="btxt"
                disabled={busy}
                onClick={() =>
                  setMissingFiles((old) => old.filter((x) => x !== f))
                }
              >
                제외
              </button>
            </div>
          ))}
          <label>
            파일 다시 선택
            <input
              type="file"
              multiple
              disabled={busy}
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                const matching = selected.filter((f) =>
                  missingFiles.some((m) => sameFile(f, m)),
                );
                setFiles((old) => [
                  ...old.filter((f) => !matching.some((m) => sameFile(f, m))),
                  ...matching,
                ]);
                setMissingFiles((old) =>
                  old.filter((m) => !matching.some((f) => sameFile(m, f))),
                );
                e.target.value = "";
              }}
            />
          </label>
        </section>
      )}
      {step === 3 && (
        <p className="note note--tint" role="note">
          가이드라인을 정리한 참고 자료예요. 최종 설계는 규제기관, 담당 기관과
          함께 정해요.
        </p>
      )}
      {error && (
        <p className="note note--err" role="alert">
          {error}
        </p>
      )}
      <div className="request__footer">
        {step > 0 && !pendingNo && (
          <button className="b2" disabled={busy} onClick={() => go(step - 1)}>
            이전
          </button>
        )}
        {quick ? (
          <button className="b1" disabled={busy} onClick={toChat}>
            다음
          </button>
        ) : step < 3 ? (
          <button
            className="b1"
            disabled={busy}
            onClick={() => {
              // 1단계는 시험물질명이 있어야 넘어간다 (시안 r-new2 ferr). 나머지 필수 칸은 보내기 전에 다시 본다
              if (step === 0 && !String(values.substance || "").trim()) return showFieldErr({ substance: "시험물질명이나 코드명을 입력해 주세요." });
              if (step === 0 && !cats.length) return showFieldErr({ categories: "시험 항목을 하나 이상 골라 주세요." });
              if (editingReview) {
                setEditingReview(false);
                go(3);
              } else go(step + 1);
            }}
          >
            {editingReview ? "고치기 완료" : "다음"}
          </button>
        ) : (
          <button
            className="b1"
            disabled={busy || !contactOk || preview}
            onClick={submit}
          >
            {preview
              ? "검토용 화면 · 제출 불가"
              : busy
                ? "보내는 중"
                : pendingNo
                  ? "첨부 다시 올리기"
                  : "견적 요청 보내기"}
          </button>
        )}
        {step === 3 && pendingNo && !preview && (
          <button className="b2" disabled={busy} onClick={sendWithoutFailed}>
            지금 첨부로 보내기
          </button>
        )}
      </div>
      {verifyModal}
    </div>
  );
}
