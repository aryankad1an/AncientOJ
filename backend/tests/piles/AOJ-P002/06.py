def generate(rnd):
    t = 10000
    print(t)
    for _ in range(t):
        print(*[rnd.randint(0, 10 ** 9) for _ in range(3)])
