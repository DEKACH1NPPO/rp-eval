/** 케이스의 캐릭터 설정과 이전 대화를 접어서 보여주고, 마지막 유저 발화는 항상 보여준다. */
export default function CaseContext({ system, messages }: { system: string; messages: { role: string; content: string }[] }) {
  const last = messages[messages.length - 1];
  return (
    <>
      <details>
        <summary>캐릭터 설정과 이전 대화 {messages.length > 1 ? `(${messages.length - 1}턴)` : ''}</summary>
        <div className="ctx pre"><b>설정</b>{'\n'}{system}</div>
        {messages.slice(0, -1).map((m, i) => (
          <div key={i} className={`turn pre ${m.role}`}><span className="muted small">{m.role === 'user' ? '유저' : '캐릭터'}</span>{'\n'}{m.content}</div>
        ))}
      </details>
      {last && <div className="turn user pre"><span className="muted small">유저</span>{'\n'}{last.content}</div>}
    </>
  );
}
