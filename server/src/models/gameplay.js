export function clearPlan(tx, strategyId) {
  for (const table of [
    'gameplay_strategy_steps',
    'gameplay_movement_points',
    'gameplay_movement_paths',
    'gameplay_pins',
    'gameplay_instructions',
    'gameplay_strategy_parties',
  ]) {
    for (const row of tx.list(table).filter((item) => item.strategy_id === strategyId)) {
      tx.remove(table, row.id)
    }
  }
}

export function writePlan(tx, strategyId, plan) {
  for (const party of plan.parties) {
    tx.insert('gameplay_strategy_parties', { strategy_id: strategyId, ...party })
  }
  for (const pin of plan.pins) {
    tx.insert('gameplay_pins', { ...pin, strategy_id: strategyId })
  }
  plan.paths.forEach((path, index) => {
    tx.insert('gameplay_movement_paths', {
      id: path.id,
      strategy_id: strategyId,
      party_id: path.party_id,
      name: path.name,
      sort_order: index,
    })
    path.points.forEach((point, pointIndex) => {
      tx.insert('gameplay_movement_points', {
        strategy_id: strategyId,
        path_id: path.id,
        sort_order: pointIndex,
        ...point,
      })
    })
  })
  for (const instruction of plan.instructions) {
    if (instruction.content) {
      tx.insert('gameplay_instructions', { strategy_id: strategyId, ...instruction })
    }
  }
  plan.steps.forEach((step, index) => {
    tx.insert('gameplay_strategy_steps', {
      strategy_id: strategyId,
      sort_order: index,
      ...step,
    })
  })
}
