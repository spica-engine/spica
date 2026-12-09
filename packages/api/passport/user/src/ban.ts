import {UnauthorizedException} from "@nestjs/common";
import {User} from "@spica-server/interface-passport-user";

export function formatRemainingDuration(remainingSeconds: number) {
  const result = [];

  const hours = Math.floor(remainingSeconds / (60 * 60));
  if (hours) {
    result.push(`${hours} hours`);
    remainingSeconds = remainingSeconds - hours * (60 * 60);
  }

  const minutes = Math.floor(remainingSeconds / 60);
  if (minutes) {
    result.push(`${minutes} minutes`);
    remainingSeconds = remainingSeconds - minutes * 60;
  }

  if (remainingSeconds) {
    result.push(`${Math.floor(remainingSeconds)} seconds`);
  }

  return result.join(" ");
}

export function checkUserBan(user: Pick<User, "bannedUntil">) {
  if (!user.bannedUntil) {
    return;
  }
  const bannedUntilDate = new Date(user.bannedUntil);
  if (!isNaN(bannedUntilDate.getTime()) && new Date() < bannedUntilDate) {
    const remainingSeconds = (bannedUntilDate.getTime() - new Date().getTime()) / 1000;
    throw new UnauthorizedException(
      `User is banned. Try again after ${formatRemainingDuration(remainingSeconds)}.`
    );
  }
}
