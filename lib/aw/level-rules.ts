/** Shared allowlist, labels and constraints for the administrator form and D1. */
export const fields: Record<string, [string, number, number, number?]> = {
  player: ["AgePlayer od", 1, 5000],
  leader: ["AgeLeader od", 2, 10000],
  starter_hours: ["AgeStarter · hodiny", 1, 720],
  player_hours: ["AgePlayer · hodiny", 1, 720],
  leader_hours: ["AgeLeader · hodiny", 1, 720],
  grace_days: ["Ochranná lhůta ve dnech", 1, 365],
  photo_cap: ["Strop bodů za fotky", 0, 40],
  invite_cap: ["Strop za pozvánky", 0, 100],
  feed_weight: ["Váha Power Score ve Feedu (%)", 0, 60],
  min_photos: ["Fotky v AW skóre", 1, 1000],
  min_tips: ["Přijaté tipy", 1, 100000],
  min_people: ["Různí tipující", 1, 10000],
  min_account_days: ["Stáří účtu ve dnech", 1, 3650],
  min_leader_days: ["Dny jako AgeLeader", 1, 365],
  min_new: ["Nové fotky pro pokrok", 1, 100],
  min_difference: ["Minimum mladšího dojmu (%)", 0.01, 99, 0.01],
  exceptional: ["Výjimečný výsledek (%)", 0.01, 99, 0.01],
  progress: ["Zlepšení AW skóre (p. b.)", 0.01, 100, 0.01],
  min_tracking_days: ["Dny sledování pokroku", 1, 365],
};
export function validRules(x: Record<string, number>) {
  return (
    Object.entries(fields).every(
      ([k, [, min, max, step = 1]]) =>
        Number.isFinite(x[k]) &&
        x[k] >= min &&
        x[k] <= max &&
        Math.abs(x[k] / step - Math.round(x[k] / step)) < 1e-8,
    ) &&
    x.leader > x.player &&
    x.starter_hours >= x.player_hours &&
    x.player_hours >= x.leader_hours &&
    x.exceptional >= x.min_difference &&
    x.min_people <= x.min_tips
  );
}
