package com.application.rdagent.common

import androidx.lifecycle.LifecycleOwner

/** Dispatches Back through the guard registered for the current destination. */
class AgentBackGuards {
    private val guards = mutableMapOf<LifecycleOwner, (() -> Unit) -> Unit>()

    fun register(owner: LifecycleOwner, onBack: (leave: () -> Unit) -> Unit): () -> Unit {
        guards[owner] = onBack
        return { if (guards[owner] === onBack) guards.remove(owner) }
    }

    fun requestBack(owner: LifecycleOwner, leave: () -> Unit) {
        val guard = guards[owner]
        if (guard != null) guard(leave) else leave()
    }

    fun clear() = guards.clear()
}
