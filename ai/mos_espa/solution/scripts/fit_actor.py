import argparse
from pathlib import Path
import sys

ML_PACKAGES = Path('/home/indrath/internship/code/.internship/lib/python3.13/site-packages')
if ML_PACKAGES.exists():
    sys.path.insert(0, str(ML_PACKAGES))

import numpy as np
import torch
from stable_baselines3 import TD3

from export_policy import encode
from wasm_race import WasmRace

TEACHER = (12.821091, 0.35254547, 2.611053, 2.3443608, 1.8887994, 1.0768021)
STALE_AWARE = False


def teacher_action(observation):
    o = observation[-32:]
    lookahead, blend_gain, y_gain, danger_x, slow_vx, x_gain = TEACHER
    vx, vy, vz = float(o[0]) * 12, float(o[1]) * 12, float(o[2]) * 4
    stale = STALE_AWARE and o[16] > 0 and o[24] * vx >= o[16] * 30 - 0.3
    dx, dy, next_dy = float(o[15 if stale else 9]) * 30, float(o[17 if stale else 10]) * 30, float(o[17]) * 30
    dz, next_dz = float(o[12 if stale else 11]) * 8, float(o[12]) * 8
    heading_error, yaw_rate = 0.0 if stale else float(o[14]) * np.pi, float(o[3]) * 2.5
    blend = 1.0 if stale else np.clip((dx - 1) / lookahead, 0, 1)
    target_y = dy + (next_dy - dy) * (1 - blend) * blend_gain
    desired_vy = np.clip(target_y * y_gain, -9, 9)
    desired_vx = -5 if dx < -0.25 else slow_vx if dx < danger_x and (abs(dy) > 1.7 or abs(heading_error) > 0.18) else 12
    forward = np.clip((desired_vx - vx) * x_gain, -1, 1)
    lateral = np.clip((desired_vy - vy) * 0.8, -1, 1)
    target_z = dz + (next_dz - dz) * (1 - blend) * 0.3
    desired_vz = np.clip(target_z * 1.8, -3, 3)
    vertical = (desired_vz - vz) * 0.9 + 0.18 * (forward * forward + 0.64 * lateral * lateral)
    return np.clip([forward, lateral, heading_error * 2.0 - yaw_rate * 0.8, vertical], -1, 1).astype(np.float32)


def demonstrate(model, env, episodes, epochs, seed_base, rollout_actor=False):
    observations, actions = [], []
    for episode in range(episodes):
        obs, _ = env.reset(seed=seed_base + episode)
        while True:
            action = teacher_action(obs)
            observations.append(obs.copy())
            actions.append(action)
            applied = model.predict(obs, deterministic=True)[0] if rollout_actor else action
            obs, _, done, _, info = env.step(applied)
            if done:
                break
        print(f'{"DAgger" if rollout_actor else "teacher"} episode={episode + 1}/{episodes} gates={info["gates"]} won={info["won"]}', flush=True)
    states = torch.as_tensor(np.asarray(observations), dtype=torch.float32, device=model.device)
    targets = torch.as_tensor(np.asarray(actions), dtype=torch.float32, device=model.device)
    optimizer = model.policy.actor.optimizer
    rng = np.random.default_rng(20261201)
    for epoch in range(epochs):
        order = torch.as_tensor(rng.permutation(len(states)), device=model.device)
        total = torch.zeros((), device=model.device)
        for start in range(0, len(states), 512):
            indices = order[start:start + 512]
            loss = torch.nn.functional.mse_loss(model.policy.actor(states[indices]), targets[indices])
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
            total += loss.detach() * len(indices)
        print(f'{"DAgger" if rollout_actor else "teacher"} epoch={epoch + 1}/{epochs} mse={total.item() / len(states):.5f}', flush=True)
    model.policy.actor_target.load_state_dict(model.policy.actor.state_dict())


def actor_layers(model):
    layers = [layer for layer in model.policy.actor.mu if isinstance(layer, torch.nn.Linear)]
    if [tuple(layer.weight.shape) for layer in layers] != [(128, 128), (128, 128), (4, 128)]:
        raise ValueError('actor architecture does not match upload schema')
    return layers


def export_actor(model, round_id, path):
    weights = []
    for layer in actor_layers(model):
        weights.extend(layer.weight.detach().cpu().numpy().ravel().tolist())
        weights.extend(layer.bias.detach().cpu().numpy().ravel().tolist())
    path.write_bytes(encode(round_id, weights))


def main():
    global TEACHER, STALE_AWARE
    parser = argparse.ArgumentParser()
    parser.add_argument('--artifact', type=Path, required=True)
    parser.add_argument('--round', type=int, default=1)
    parser.add_argument('--output', type=Path, default=Path('models/player-actor-round-1.bin'))
    parser.add_argument('--resume', type=Path)
    parser.add_argument('--seed', type=int, default=20261201)
    parser.add_argument('--device', choices=('auto', 'cuda', 'cpu'), default='auto')
    parser.add_argument('--learning-rate', type=float, default=3e-4)
    parser.add_argument('--teacher-episodes', type=int, default=0)
    parser.add_argument('--teacher-epochs', type=int, default=20)
    parser.add_argument('--dagger-episodes', type=int, default=0)
    parser.add_argument('--dagger-epochs', type=int, help='DAgger refit epochs (defaults to teacher epochs)')
    parser.add_argument('--teacher-params', nargs=6, type=float, metavar=('LOOKAHEAD', 'BLEND', 'LATERAL', 'DANGER_X', 'SLOW_VX', 'FORWARD_GAIN'))
    parser.add_argument('--stale-aware', action='store_true', help='teacher steers for the next gate when guidance is stale')
    args = parser.parse_args()
    STALE_AWARE = args.stale_aware
    if args.teacher_params:
        TEACHER = tuple(args.teacher_params)
    if not args.teacher_episodes and not args.dagger_episodes:
        parser.error('choose teacher episodes or DAgger episodes')
    device = 'cuda' if args.device == 'auto' and torch.cuda.is_available() else args.device
    if device == 'auto':
        device = 'cpu'
    if device == 'cuda' and not torch.cuda.is_available():
        parser.error('CUDA requested but unavailable')
    print(f'actor device: {device}', flush=True)
    torch.set_num_threads(2)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    env = WasmRace(args.artifact, seed_base=args.seed)
    try:
        model = TD3.load(args.resume, env=env, device=device) if args.resume else TD3(
            'MlpPolicy', env,
            policy_kwargs={'net_arch': [128, 128], 'activation_fn': torch.nn.Tanh},
            learning_rate=args.learning_rate, buffer_size=1,
            seed=args.seed, verbose=0, device=device,
        )
        if args.resume:
            for group in model.policy.actor.optimizer.param_groups:
                group['lr'] = args.learning_rate
        if args.teacher_episodes:
            demonstrate(model, env, args.teacher_episodes, args.teacher_epochs, 10000)
        if args.dagger_episodes:
            demonstrate(model, env, args.dagger_episodes,
                        args.dagger_epochs if args.dagger_epochs is not None else args.teacher_epochs,
                        20000, rollout_actor=True)
        export_actor(model, args.round, args.output)
        model.save(args.output.with_suffix('.zip'))
        print(f'Actor fitting complete: {args.output}', flush=True)
    finally:
        env.close()


if __name__ == '__main__':
    main()
