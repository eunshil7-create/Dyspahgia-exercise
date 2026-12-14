// 목표 도달 → 유지 시간(초) 카운트 → 기준치 이하 복귀 후 다음 횟수 인정
export class RepJudge {
  constructor(exercise) {
    this.exercise = exercise;
    this.target = exercise.target;
    this.holdSeconds = exercise.holdSeconds;
    this.targetReps = exercise.targetReps;
    this.reps = 0;
    this.holdStartTime = null;
    this.needReset = false; // 1회 성공 후 수치가 내려갈 때까지 중복 카운트 방지
  }

  setTarget(newTarget) {
    this.target = Number(newTarget);
  }

  resetHold() {
    this.holdStartTime = null;
  }

  update(value, nowMs) {
    if (this.reps >= this.targetReps) {
      return {
        reps: this.reps,
        holdElapsed: this.holdSeconds,
        justCompletedRep: false,
        finished: true,
        statusText: `목표 ${this.targetReps}회를 모두 완료했습니다!`
      };
    }

    const resetThreshold = this.target * (this.exercise.resetRatio || 0.55);

    // 이미 1회 인정된 상태라면 수치가 내려갈 때까지 대기
    if (this.needReset) {
      if (value <= resetThreshold) {
        this.needReset = false;
        return {
          reps: this.reps,
          holdElapsed: 0,
          justCompletedRep: false,
          finished: false,
          statusText: "좋습니다! 다음 동작을 준비하세요."
        };
      }
      return {
        reps: this.reps,
        holdElapsed: 0,
        justCompletedRep: false,
        finished: false,
        statusText: "잠시 원래 자세로 돌아가세요."
      };
    }

    // 목표치 이상 도달 시 유지 시간 측정
    if (value >= this.target) {
      if (this.holdStartTime === null) {
        this.holdStartTime = nowMs;
      }
      const elapsed = (nowMs - this.holdStartTime) / 1000;

      if (elapsed >= this.holdSeconds) {
        this.reps += 1;
        this.holdStartTime = null;
        this.needReset = true;
        return {
          reps: this.reps,
          holdElapsed: this.holdSeconds,
          justCompletedRep: true,
          finished: this.reps >= this.targetReps,
          statusText: `성공! (${this.reps} / ${this.targetReps}회)`
        };
      }

      return {
        reps: this.reps,
        holdElapsed: elapsed,
        justCompletedRep: false,
        finished: false,
        statusText: `유지 중... ${elapsed.toFixed(1)}초 / ${this.holdSeconds}초`
      };
    } else {
      this.holdStartTime = null;
      return {
        reps: this.reps,
        holdElapsed: 0,
        justCompletedRep: false,
        finished: false,
        statusText: "목표 자세까지 조금 더 움직여 보세요."
      };
    }
  }
}
