function makeUnitText(rawNumberValue, shortUnitText) {
  let shortNumberValue;
  if (rawNumberValue < 10) {
    shortNumberValue = Number(rawNumberValue.toFixed(1));
  } else {
    shortNumberValue = Math.round(rawNumberValue);
  }
  return shortNumberValue + shortUnitText;
}

function makeTimeText(rawTimeValue, allowZeroTime) {
  let safeTimeValue = Math.max(0, rawTimeValue);
  let totalSecondCount = Math.round(safeTimeValue / 1000);
  if (safeTimeValue < ONE_MINUTE_TIME && totalSecondCount < 60) {
    if (!allowZeroTime && totalSecondCount === 0) {
      return "1s";
    }
    return totalSecondCount + "s";
  }
  let totalMinuteCount = Math.round(safeTimeValue / ONE_MINUTE_TIME);
  if (safeTimeValue < ONE_HOUR_TIME && totalMinuteCount < 60) {
    return totalMinuteCount + "m";
  }
  if (safeTimeValue < 48 * ONE_HOUR_TIME) {
    return makeUnitText(safeTimeValue / ONE_HOUR_TIME, "h");
  }
  return makeUnitText(safeTimeValue / ONE_DAY_TIME, "d");
}
