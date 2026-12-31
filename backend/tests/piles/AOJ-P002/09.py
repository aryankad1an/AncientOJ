def generate(rnd):
    # all three close to 10^9, the sum does not fit in an int
    t = 10000
    print(t)
    for _ in range(t):
        print(*[10 ** 9 - rnd.randint(0, 5) for _ in range(3)])
