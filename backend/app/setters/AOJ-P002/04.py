def generate(rnd):
    # every triple up to 12, easy to compare with a brute force
    cases = [(a, b, c) for a in range(13) for b in range(13) for c in range(13)]
    print(len(cases))
    for a, b, c in cases:
        print(a, b, c)
